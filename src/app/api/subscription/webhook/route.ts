import "server-only";

import { NextResponse } from "next/server";
import { verifyWebhook, PLAN_PRICES } from "@/lib/payment/hitpay";
import { parseReference, createPaymentRecord } from "@/lib/payment/payments";
import {
  activateSubscription,
  getActiveSubscription,
  enableAutoRenew,
  extendPeriod,
  periodEnd,
} from "@/lib/payment/subscriptions";
import { createInvoice } from "@/lib/payment/invoices";
import { sendPaymentReceipt } from "@/lib/email/resend";
import { createServiceClient } from "@/lib/supabase/server";
import { getTenantConfig } from "@/lib/tenant/config";
import { getEvolutionConfig, sendText } from "@/lib/whatsapp/evolution";
import { grantMonthlyCredits } from "@/lib/credits/balance";
import { log } from "@/lib/log";
import { TIER_LIMITS, type Tier } from "@/lib/tenant/types";

export const dynamic = "force-dynamic";

/**
 * HitPay webhook handler.
 *
 * Handles two event categories:
 *   - payment_request  (Hitpay-Event-Type: payment_request)
 *       completed → create payment record, activate subscription, create invoice,
 *                   audit log, email receipt, WhatsApp confirmation (if channel=whatsapp)
 *       failed    → create failed payment record
 *   - recurring_billing (Hitpay-Event-Type: recurring_billing)
 *       method_attached    → enableAutoRenew
 *       method_detached    → disable auto_renew (cancel)
 *       subscription_updated → extendPeriod
 *
 * Signature verified with HMAC-SHA256 using HITPAY_SALT.
 */
export async function POST(request: Request) {
  // -------------------------------------------------------------------------
  // 1. Read raw body (needed for HMAC verification)
  // -------------------------------------------------------------------------
  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    log.error("hitpay.webhook_read_failed");
    return NextResponse.json({ error: "invalid_payload" }, { status: 400 });
  }

  // -------------------------------------------------------------------------
  // 2. Verify HMAC-SHA256 signature
  // -------------------------------------------------------------------------
  const signature = request.headers.get("Hitpay-Signature") ?? "";

  if (!signature) {
    log.warn("hitpay.webhook_missing_signature");
    return NextResponse.json({ error: "missing_signature" }, { status: 400 });
  }

  let valid: boolean;
  try {
    valid = verifyWebhook(rawBody, signature);
  } catch (err) {
    log.error("hitpay.webhook_verify_error", { err });
    return NextResponse.json({ error: "signature_check_failed" }, { status: 500 });
  }

  if (!valid) {
    log.warn("hitpay.webhook_invalid_signature");
    return NextResponse.json({ received: true, valid: false });
  }

  // -------------------------------------------------------------------------
  // 3. Parse JSON body
  // -------------------------------------------------------------------------
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    log.error("hitpay.webhook_parse_failed");
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const eventType = request.headers.get("Hitpay-Event-Type") ?? "";
  const objectType = request.headers.get("Hitpay-Event-Object") ?? "";

  log.info("hitpay.webhook_received", { eventType, objectType });

  // -------------------------------------------------------------------------
  // 4. Route by event type
  // -------------------------------------------------------------------------
  if (eventType === "payment_request") {
    return handlePaymentRequest(payload);
  }

  if (eventType === "recurring_billing") {
    return handleRecurringBilling(payload, objectType);
  }

  log.warn("hitpay.webhook_unknown_event_type", { eventType, objectType });
  return NextResponse.json({ received: true, skipped: true });
}

// =============================================================================
// payment_request handler
// =============================================================================

async function handlePaymentRequest(
  payload: Record<string, unknown>,
): Promise<NextResponse> {
  const paymentId = (payload["id"] as string | undefined) ?? "";
  const status = (payload["status"] as string | undefined) ?? "";
  const referenceNumber = (payload["reference_number"] as string | undefined) ?? "";
  const amountRaw = (payload["amount"] as string | undefined) ?? "0";
  const currency = (payload["currency"] as string | undefined) ?? "MYR";
  const paymentMethod = (payload["payment_method"] as string | undefined) ?? null;
  const customerEmail = (payload["email"] as string | undefined) ?? null;

  log.info("hitpay.payment_request", { paymentId, status, referenceNumber });

  // Parse reference: {institutionId}:{tier}:{channel}:{timestamp} (or legacy 3-part)
  const ref = parseReference(referenceNumber);
  if (!ref) {
    log.error("hitpay.webhook_bad_reference", { referenceNumber });
    return NextResponse.json({ received: true, error: "bad_reference" });
  }

  const { institutionId, tier, channel } = ref;

  if (tier !== "basic" && tier !== "pro") {
    log.error("hitpay.webhook_bad_tier", { tier, referenceNumber });
    return NextResponse.json({ received: true, error: "bad_tier" });
  }

  const supabase = createServiceClient();

  // -------------------------------------------------------------------------
  // Failed payment — record and return
  // -------------------------------------------------------------------------
  if (status === "failed" || status === "expired") {
    try {
      await createPaymentRecord(supabase, {
        institutionId,
        hitpayPaymentId: paymentId,
        amount: parseFloat(amountRaw),
        currency,
        status,
        paymentMethod,
        referenceNumber,
        metadata: { event_type: "payment_request", raw_status: status },
      });
      log.info("hitpay.payment_failed_recorded", { institutionId, paymentId, status });
    } catch (err) {
      log.error("hitpay.payment_failed_record_error", { err, institutionId, paymentId });
    }
    return NextResponse.json({ received: true, status });
  }

  // -------------------------------------------------------------------------
  // Completed payment
  // -------------------------------------------------------------------------
  if (status !== "completed") {
    log.info("hitpay.payment_not_actionable", { status, paymentId });
    return NextResponse.json({ received: true, status });
  }

  try {
    // 4a. Activate subscription
    const subscription = await activateSubscription(supabase, institutionId, tier as Tier);

    // 4a.1. Grant monthly credits for the new billing period
    const tierLimits = TIER_LIMITS[tier as keyof typeof TIER_LIMITS];
    if (tierLimits) {
      await grantMonthlyCredits(supabase, institutionId, tierLimits.monthlyCredits);
    }

    // 4b. Create payment record (linked to new subscription)
    const payment = await createPaymentRecord(supabase, {
      institutionId,
      subscriptionId: subscription.id,
      hitpayPaymentId: paymentId,
      amount: parseFloat(amountRaw),
      currency,
      status: "completed",
      paymentMethod,
      referenceNumber,
      paidAt: new Date().toISOString(),
      metadata: { event_type: "payment_request", channel },
    });

    // 4c. Create invoice
    const invoice = await createInvoice(supabase, {
      institutionId,
      paymentId: payment.id,
      amount: parseFloat(amountRaw),
      currency,
      tier: tier as Tier,
      periodStart: subscription.currentPeriodStart,
      periodEnd: subscription.currentPeriodEnd,
    });

    // 4d. Audit log
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (supabase as any).from("audit_logs").insert({
      institution_id: institutionId,
      actor_id: institutionId, // system action — no user context in webhook
      action: "subscription.upgraded",
      entity_type: "subscription",
      entity_id: subscription.id,
      details: {
        tier,
        amount: amountRaw,
        currency,
        payment_id: paymentId,
        invoice_number: invoice.invoiceNumber,
        reference_number: referenceNumber,
        channel,
        event_type: "payment_request",
      },
    });

    log.info("hitpay.upgrade_success", {
      institutionId,
      tier,
      paymentId,
      subscriptionId: subscription.id,
      invoiceNumber: invoice.invoiceNumber,
    });

    // 4e. Email receipt (best-effort — don't fail the webhook on email errors)
    if (customerEmail) {
      const planInfo = PLAN_PRICES[tier];
      const planName = planInfo?.label ?? tier;
      const receiptDate = new Date().toLocaleDateString("en-MY", {
        year: "numeric",
        month: "long",
        day: "numeric",
      });

      sendPaymentReceipt({
        to: customerEmail,
        invoiceNumber: invoice.invoiceNumber,
        planName,
        amount: amountRaw,
        currency,
        date: receiptDate,
      }).catch((err) => {
        log.error("hitpay.email_receipt_error", { err, institutionId, invoiceNumber: invoice.invoiceNumber });
      });
    }

    // 4f. WhatsApp confirmation (best-effort — only when channel=whatsapp)
    if (channel === "whatsapp") {
      sendWhatsAppConfirmation(supabase, institutionId, tier, amountRaw, currency).catch((err) => {
        log.error("hitpay.whatsapp_confirmation_error", { err, institutionId });
      });
    }
  } catch (err) {
    log.error("hitpay.upgrade_failed", { err, institutionId, tier });
    // Return 500 so HitPay retries
    return NextResponse.json({ error: "processing_failed" }, { status: 500 });
  }

  return NextResponse.json({ received: true, status });
}

// =============================================================================
// recurring_billing handler
// =============================================================================

async function handleRecurringBilling(
  payload: Record<string, unknown>,
  objectType: string,
): Promise<NextResponse> {
  const recurringId = (payload["id"] as string | undefined) ?? "";
  const customerEmail = (payload["customer_email"] as string | undefined) ?? null;

  log.info("hitpay.recurring_billing", { objectType, recurringId, customerEmail });

  // Identify the institution from the subscription that holds this recurring billing ID.
  // HitPay does not include our reference in recurring_billing events, so we look up
  // by hitpay_recurring_id when it is already set, or fall back to customer email.
  const supabase = createServiceClient();

  if (objectType === "method_attached") {
    // A card was saved — enable auto-renew on the most recently activated subscription.
    // We locate the subscription by customer email via tenant_config → institution_id.
    if (!customerEmail) {
      log.warn("hitpay.recurring_billing.no_email", { objectType });
      return NextResponse.json({ received: true, skipped: true });
    }

    try {
      const institutionId = await resolveInstitutionByEmail(supabase, customerEmail);
      if (!institutionId) {
        log.warn("hitpay.recurring_billing.institution_not_found", { customerEmail });
        return NextResponse.json({ received: true, skipped: true });
      }

      const subscription = await getActiveSubscription(supabase, institutionId);
      if (!subscription) {
        log.warn("hitpay.recurring_billing.no_active_sub", { institutionId });
        return NextResponse.json({ received: true, skipped: true });
      }

      await enableAutoRenew(supabase, subscription.id, recurringId);
      log.info("hitpay.auto_renew_enabled", { institutionId, subscriptionId: subscription.id, recurringId });
    } catch (err) {
      log.error("hitpay.auto_renew_failed", { err, recurringId });
      return NextResponse.json({ error: "processing_failed" }, { status: 500 });
    }

    return NextResponse.json({ received: true, objectType });
  }

  if (objectType === "method_detached") {
    // Card was removed — disable auto-renew and cancel the subscription.
    try {
      const subscription = await findSubscriptionByRecurringId(supabase, recurringId);
      if (!subscription) {
        log.warn("hitpay.recurring_billing.recurring_not_found", { recurringId });
        return NextResponse.json({ received: true, skipped: true });
      }

      // Disable auto_renew by updating directly
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (supabase as any).from("subscriptions").update({
        auto_renew: false,
        status: "cancelled",
        cancelled_at: new Date().toISOString(),
      }).eq("id", subscription.id);

      log.info("hitpay.auto_renew_disabled", { subscriptionId: subscription.id, recurringId });
    } catch (err) {
      log.error("hitpay.auto_renew_disable_failed", { err, recurringId });
      return NextResponse.json({ error: "processing_failed" }, { status: 500 });
    }

    return NextResponse.json({ received: true, objectType });
  }

  if (objectType === "subscription_updated") {
    // Recurring charge succeeded — extend the billing period.
    try {
      const subscription = await findSubscriptionByRecurringId(supabase, recurringId);
      if (!subscription) {
        log.warn("hitpay.recurring_billing.recurring_not_found_for_extend", { recurringId });
        return NextResponse.json({ received: true, skipped: true });
      }

      await extendPeriod(supabase, subscription.id);

      // Grant monthly credits for the renewed period.
      const renewalLimits = TIER_LIMITS[subscription.tier as keyof typeof TIER_LIMITS];
      if (renewalLimits) {
        await grantMonthlyCredits(supabase, subscription.institutionId, renewalLimits.monthlyCredits);
      }

      // Create a payment record for the recurring charge.
      const amountRaw = (payload["amount"] as string | undefined) ?? "0";
      const currency = (payload["currency"] as string | undefined) ?? "MYR";
      const hitpayChargeId = (payload["charge_id"] as string | undefined) ?? recurringId;

      const payment = await createPaymentRecord(supabase, {
        institutionId: subscription.institutionId,
        subscriptionId: subscription.id,
        hitpayPaymentId: hitpayChargeId,
        amount: parseFloat(amountRaw),
        currency,
        status: "completed",
        paidAt: new Date().toISOString(),
        metadata: { event_type: "recurring_billing", recurring_id: recurringId },
      });

      // Create invoice for the renewal.
      const now = new Date();
      const end = periodEnd(now);
      await createInvoice(supabase, {
        institutionId: subscription.institutionId,
        paymentId: payment.id,
        amount: parseFloat(amountRaw),
        currency,
        tier: subscription.tier,
        periodStart: now.toISOString(),
        periodEnd: end.toISOString(),
      });

      log.info("hitpay.period_extended", {
        institutionId: subscription.institutionId,
        subscriptionId: subscription.id,
        recurringId,
      });
    } catch (err) {
      log.error("hitpay.extend_period_failed", { err, recurringId });
      return NextResponse.json({ error: "processing_failed" }, { status: 500 });
    }

    return NextResponse.json({ received: true, objectType });
  }

  log.warn("hitpay.recurring_billing.unknown_object_type", { objectType });
  return NextResponse.json({ received: true, skipped: true });
}

// =============================================================================
// Helpers
// =============================================================================

/**
 * Look up institution_id from an email address via the `institutions` table.
 * Falls back to null if not found.
 */
async function resolveInstitutionByEmail(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  email: string,
): Promise<string | null> {
  // institutions.contact_email or via auth.users → profiles
  const { data, error } = await supabase
    .from("institutions")
    .select("id")
    .eq("contact_email", email)
    .maybeSingle();

  if (error || !data) return null;
  return (data as Record<string, unknown>)["id"] as string;
}

/**
 * Find an active subscription by its HitPay recurring billing ID.
 */
async function findSubscriptionByRecurringId(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  recurringId: string,
): Promise<{ id: string; institutionId: string; tier: Tier } | null> {
  const { data, error } = await supabase
    .from("subscriptions")
    .select("id, institution_id, tier")
    .eq("hitpay_recurring_id", recurringId)
    .maybeSingle();

  if (error || !data) return null;
  const row = data as Record<string, unknown>;
  return {
    id: row["id"] as string,
    institutionId: row["institution_id"] as string,
    tier: (row["tier"] as Tier) ?? "free",
  };
}

/**
 * Send a WhatsApp payment confirmation to the institution's connected WhatsApp number.
 * Best-effort — errors are caught by the caller.
 */
async function sendWhatsAppConfirmation(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  institutionId: string,
  tier: string,
  amount: string,
  currency: string,
): Promise<void> {
  const wahaConfig = getEvolutionConfig();
  if (!wahaConfig) {
    log.warn("hitpay.whatsapp_confirmation_no_config", { institutionId });
    return;
  }

  const tenantConfig = await getTenantConfig(supabase, institutionId);
  if (!tenantConfig?.wahaPhone) {
    log.warn("hitpay.whatsapp_confirmation_no_phone", { institutionId });
    return;
  }

  const planInfo = PLAN_PRICES[tier];
  const planName = planInfo?.label ?? tier;
  const message =
    `✅ Payment confirmed!\n\n` +
    `Your *${planName}* subscription is now active.\n` +
    `Amount: ${currency} ${amount}\n\n` +
    `Thank you for subscribing to coursefile.ai. You can now enjoy all ${planName} features.`;

  await sendText(wahaConfig, tenantConfig.wahaPhone, message);
  log.info("hitpay.whatsapp_confirmation_sent", { institutionId, phone: tenantConfig.wahaPhone.slice(-4) });
}
