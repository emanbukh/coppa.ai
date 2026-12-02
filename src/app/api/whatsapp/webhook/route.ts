import { serverEnv } from "@/lib/env";
import { jsonError } from "@/lib/http/errors";
import { log } from "@/lib/log";
import { enqueueWhatsApp } from "@/lib/queue/queues";
import { parseWebhookPayload, verifyWebhookSignature } from "@/lib/whatsapp/evolution";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const env = serverEnv();

  // WhatsApp integration must be configured.
  if (!env.EVOLUTION_API_URL || !env.EVOLUTION_API_KEY || !env.EVOLUTION_INSTANCE) {
    return jsonError(503, "whatsapp_not_configured", "WhatsApp integration is not configured.");
  }
  if (!env.WHATSAPP_DEFAULT_INSTITUTION_ID) {
    return jsonError(503, "institution_not_configured", "Default institution is not configured for WhatsApp.");
  }

  const rawBody = await request.text();

  // Validate webhook signature if a secret is configured.
  if (env.WHATSAPP_WEBHOOK_SECRET) {
    const signature = request.headers.get("x-webhook-signature") ?? "";
    if (!verifyWebhookSignature(rawBody, signature, env.WHATSAPP_WEBHOOK_SECRET)) {
      log.warn("whatsapp.webhook_signature_invalid");
      return jsonError(401, "invalid_signature", "Invalid webhook signature.");
    }
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return jsonError(400, "invalid_json", "Invalid JSON body.");
  }

  const message = parseWebhookPayload(body);
  if (!message) {
    // Not an actionable event (status update, echo, media-only, etc.) — acknowledge silently.
    return new Response(null, { status: 200 });
  }

  try {
    await enqueueWhatsApp({
      phone: message.phone,
      text: message.text,
      pushName: message.pushName,
      messageId: message.messageId,
      institutionId: env.WHATSAPP_DEFAULT_INSTITUTION_ID,
    });
  } catch (err) {
    log.error("whatsapp.enqueue_failed", { err, phone: message.phone.slice(-4) });
    return jsonError(500, "enqueue_failed", "Failed to process message.");
  }

  return new Response(null, { status: 200 });
}
