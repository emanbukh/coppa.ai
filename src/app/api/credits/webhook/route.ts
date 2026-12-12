import "server-only";
import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { jsonError } from "@/lib/http/errors";
import { verifyWebhook } from "@/lib/payment/hitpay";
import { grantPurchasedCredits } from "@/lib/credits/balance";
import { createPaymentRecord } from "@/lib/payment/payments";
import { log } from "@/lib/log";

export const dynamic = "force-dynamic";

/**
 * HitPay webhook handler for credit pack purchases.
 *
 * Reference format: `{institutionId}:credits:{packId}:{channel}:{timestamp}`
 *
 * Signature verified with HMAC-SHA256 using HITPAY_SALT via the Hitpay-Signature header.
 * Uses the service client (RLS bypass) — no user session present in webhook context.
 * This is a reviewed exception consistent with src/app/api/subscription/webhook/route.ts.
 */
export async function POST(request: Request) {
  // -------------------------------------------------------------------------
  // 1. Read raw body (required for HMAC verification)
  // -------------------------------------------------------------------------
  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    log.error("hitpay.credits_webhook_read_failed");
    return NextResponse.json({ error: "invalid_payload" }, { status: 400 });
  }

  // -------------------------------------------------------------------------
  // 2. Verify HMAC-SHA256 signature
  // -------------------------------------------------------------------------
  const signature = request.headers.get("Hitpay-Signature") ?? "";

  if (!signature) {
    log.warn("hitpay.credits_webhook_missing_signature");
    return NextResponse.json({ error: "missing_signature" }, { status: 400 });
  }

  let valid: boolean;
  try {
    valid = verifyWebhook(rawBody, signature);
  } catch (err) {
    log.error("hitpay.credits_webhook_verify_error", { err });
    return NextResponse.json({ error: "signature_check_failed" }, { status: 500 });
  }

  if (!valid) {
    log.warn("hitpay.credits_webhook_invalid_signature");
    return jsonError(401, "invalid_signature", "Webhook signature failed.");
  }

  // -------------------------------------------------------------------------
  // 3. Parse JSON payload
  // -------------------------------------------------------------------------
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    log.error("hitpay.credits_webhook_parse_failed");
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const status = (payload["status"] as string | undefined) ?? "";

  // Only process completed payments
  if (status !== "completed") {
    log.info("hitpay.credits_webhook_not_completed", { status });
    return new Response(null, { status: 200 });
  }

  // -------------------------------------------------------------------------
  // 4. Parse reference: {institutionId}:credits:{packId}:{channel}:{timestamp}
  // -------------------------------------------------------------------------
  const referenceNumber = (payload["reference_number"] as string | undefined) ?? "";
  const parts = referenceNumber.split(":");

  if (parts[1] !== "credits" || parts.length < 5) {
    // Not a credits purchase — not our event to handle
    log.info("hitpay.credits_webhook_skipped", { referenceNumber });
    return new Response(null, { status: 200 });
  }

  const institutionId = parts[0]!;
  const packId = parts[2]!;

  // -------------------------------------------------------------------------
  // 5. Look up pack credits from DB (service client — no user session)
  // -------------------------------------------------------------------------
  const supabase = createServiceClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: pack, error: packError } = await (supabase as any)
    .from("credit_packs")
    .select("credits")
    .eq("id", packId)
    .single();

  if (packError || !pack) {
    log.error("credits.webhook_unknown_pack", { packId, referenceNumber });
    return new Response(null, { status: 200 });
  }

  // -------------------------------------------------------------------------
  // 6. Create payment record and grant credits
  // -------------------------------------------------------------------------
  const paymentId = (payload["id"] as string | undefined) ?? `credit-${Date.now()}`;
  const amountRaw = (payload["amount"] as string | undefined) ?? "0";
  const paymentMethod = (payload["payment_method"] as string | undefined) ?? null;

  try {
    const paymentRecord = await createPaymentRecord(supabase, {
      institutionId,
      hitpayPaymentId: paymentId,
      amount: parseFloat(amountRaw),
      currency: "MYR",
      status: "completed",
      paymentMethod,
      referenceNumber,
      paidAt: new Date().toISOString(),
      metadata: { event_type: "payment_request", source: "credits" },
    });

    const credits = (pack as { credits: number }).credits;

    await grantPurchasedCredits(supabase, institutionId, credits, paymentRecord.id);

    // Audit log — no user actor in webhook context
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (supabase as any).from("audit_logs").insert({
      institution_id: institutionId,
      actor_id: institutionId,
      action: "credits.purchased",
      entity_type: "payment",
      entity_id: paymentRecord.id,
      details: {
        pack_id: packId,
        credits,
        amount: amountRaw,
        currency: "MYR",
        payment_id: paymentId,
        reference_number: referenceNumber,
      },
    });

    log.info("credits.webhook_granted", { institutionId, packId, credits });
  } catch (err) {
    log.error("credits.webhook_grant_failed", { err, institutionId, packId });
    return NextResponse.json({ error: "processing_failed" }, { status: 500 });
  }

  return new Response(null, { status: 200 });
}
