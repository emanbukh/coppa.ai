import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { whatsappJobSchema, type WhatsAppJobData } from "@/lib/queue/jobs";
import { getEvolutionConfig } from "@/lib/whatsapp/evolution";
import { handleWhatsAppMessage } from "@/lib/whatsapp/handler";
import { log } from "@/lib/log";

export async function processWhatsApp(supabase: SupabaseClient<Database>, raw: WhatsAppJobData): Promise<void> {
  const data = whatsappJobSchema.parse(raw);

  const config = getEvolutionConfig();
  if (!config) {
    log.error("whatsapp.worker_not_configured", { reason: "Evolution API env vars missing" });
    return;
  }

  await handleWhatsAppMessage(supabase, config, {
    phone: data.phone,
    text: data.text,
    pushName: data.pushName,
    messageId: data.messageId,
    institutionId: data.institutionId,
    appUrl: process.env.NEXT_PUBLIC_APP_URL ?? "https://coursefile.azizanos.io",
  });
}
