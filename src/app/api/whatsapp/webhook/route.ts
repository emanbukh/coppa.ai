import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { serverEnv } from "@/lib/env";
import { jsonError } from "@/lib/http/errors";
import { log } from "@/lib/log";
import { getEvolutionConfig, parseWebhookPayload, verifyWebhookSignature } from "@/lib/whatsapp/evolution";
import { handleWhatsAppMessage } from "@/lib/whatsapp/handler";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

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
    return new Response(null, { status: 200 });
  }

  const config = getEvolutionConfig();
  if (!config) {
    return jsonError(503, "evolution_not_configured", "Evolution API not configured.");
  }

  // Process inline (no worker needed). Service-role client bypasses RLS.
  const supabase = createClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.SUPABASE_SECRET_KEY ?? env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    { auth: { persistSession: false } },
  );

  try {
    await handleWhatsAppMessage(supabase, config, {
      phone: message.phone,
      text: message.text,
      pushName: message.pushName,
      messageId: message.messageId,
      institutionId: env.WHATSAPP_DEFAULT_INSTITUTION_ID,
      appUrl: env.NEXT_PUBLIC_APP_URL,
      document: message.document,
    });
  } catch (err) {
    log.error("whatsapp.handle_failed", { err, phone: message.phone.slice(-4) });
    // Still return 200 so Evolution API doesn't retry endlessly.
  }

  return new Response(null, { status: 200 });
}
