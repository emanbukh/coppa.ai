import { createHmac, timingSafeEqual } from "node:crypto";
import { log } from "@/lib/log";

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export interface EvolutionConfig {
  apiUrl: string;
  apiKey: string;
  instance: string;
}

export function getEvolutionConfig(): EvolutionConfig | null {
  const apiUrl = process.env.EVOLUTION_API_URL;
  const apiKey = process.env.EVOLUTION_API_KEY;
  const instance = process.env.EVOLUTION_INSTANCE;
  if (!apiUrl || !apiKey || !instance) return null;
  return { apiUrl, apiKey, instance };
}

// ---------------------------------------------------------------------------
// Webhook signature validation
// ---------------------------------------------------------------------------

export function verifyWebhookSignature(payload: string, signature: string, secret: string): boolean {
  const expected = createHmac("sha256", secret).update(payload).digest("hex");
  try {
    return timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Inbound message parsing
// ---------------------------------------------------------------------------

export interface DocumentInfo {
  /** Media URL to download from Evolution API. */
  url: string;
  mimetype: string;
  fileName: string | null;
}

export interface InboundMessage {
  event: string;
  instance: string;
  phone: string;
  text: string;
  pushName: string | null;
  messageId: string;
  timestamp: number;
  /** Attached document, if any. */
  document: DocumentInfo | null;
}

/**
 * Parse an Evolution API webhook payload into a normalised inbound message.
 * Returns null for events we don't handle (status updates, fromMe echoes, etc.).
 */
export function parseWebhookPayload(body: unknown): InboundMessage | null {
  if (!body || typeof body !== "object") return null;
  const payload = body as Record<string, unknown>;

  if (payload.event !== "messages.upsert") return null;

  const data = payload.data as Record<string, unknown> | undefined;
  if (!data) return null;

  const key = data.key as Record<string, unknown> | undefined;
  if (!key) return null;

  // Ignore messages sent by us (echoes).
  if (key.fromMe === true) return null;

  const remoteJid = key.remoteJid as string | undefined;
  if (!remoteJid || !remoteJid.endsWith("@s.whatsapp.net")) return null;
  const phone = remoteJid.replace("@s.whatsapp.net", "");

  // Extract text from various message types.
  const message = data.message as Record<string, unknown> | undefined;
  if (!message) return null;

  const text =
    (message.conversation as string) ??
    (message.extendedTextMessage as Record<string, unknown> | undefined)?.text ??
    null;

  // Extract document info if present.
  const docMsg = (message.documentMessage ?? message.documentWithCaptionMessage) as Record<string, unknown> | undefined;
  let document: DocumentInfo | null = null;
  if (docMsg) {
    // documentWithCaptionMessage wraps the actual document message
    const inner = (docMsg.message as Record<string, unknown> | undefined)?.documentMessage as Record<string, unknown> | undefined;
    const doc = inner ?? docMsg;
    const mimetype = (doc.mimetype as string) ?? "";
    const url = (doc.url as string) ?? (doc.directPath as string) ?? "";
    const fileName = (doc.fileName as string) ?? null;
    if (url && SUPPORTED_DOC_MIMES.has(mimetype)) {
      document = { url, mimetype, fileName };
    }
  }

  // Caption text from document messages.
  const caption = docMsg
    ? ((docMsg.message as Record<string, unknown> | undefined)?.documentMessage as Record<string, unknown> | undefined)?.caption ??
      (docMsg as Record<string, unknown>).caption ??
      null
    : null;

  const finalText = (typeof text === "string" && text.trim()) ? text.trim()
    : (typeof caption === "string" && caption.trim()) ? caption.trim()
    : document ? `[Uploaded document: ${document.fileName ?? "file"}]`
    : null;

  if (!finalText) return null;

  return {
    event: payload.event as string,
    instance: (payload.instance as string) ?? "",
    phone,
    text: finalText,
    pushName: typeof data.pushName === "string" ? data.pushName : null,
    messageId: (key.id as string) ?? "",
    timestamp: typeof data.messageTimestamp === "number" ? data.messageTimestamp : Math.floor(Date.now() / 1000),
    document,
  };
}

const SUPPORTED_DOC_MIMES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword",
]);

// ---------------------------------------------------------------------------
// Download document from Evolution API
// ---------------------------------------------------------------------------

export async function downloadMedia(config: EvolutionConfig, messageId: string): Promise<{ data: Uint8Array; mimetype: string } | null> {
  const url = `${config.apiUrl}/chat/getBase64FromMediaMessage/${config.instance}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: config.apiKey },
    body: JSON.stringify({ message: { key: { id: messageId } } }),
  });

  if (!res.ok) {
    log.error("evolution.download_failed", { status: res.status });
    return null;
  }

  const json = await res.json() as Record<string, unknown>;
  const base64 = (json.base64 as string) ?? "";
  const mimetype = (json.mimetype as string) ?? "";
  if (!base64) return null;

  return { data: Uint8Array.from(Buffer.from(base64, "base64")), mimetype };
}

// ---------------------------------------------------------------------------
// Outbound: send text message
// ---------------------------------------------------------------------------

const WHATSAPP_MAX_LENGTH = 4096;

export function splitMessage(text: string): string[] {
  if (text.length <= WHATSAPP_MAX_LENGTH) return [text];

  const chunks: string[] = [];
  let remaining = text;

  while (remaining.length > 0) {
    if (remaining.length <= WHATSAPP_MAX_LENGTH) {
      chunks.push(remaining);
      break;
    }

    // Try to split at a paragraph boundary.
    let splitAt = remaining.lastIndexOf("\n\n", WHATSAPP_MAX_LENGTH);
    if (splitAt < WHATSAPP_MAX_LENGTH / 2) {
      // No good paragraph break — try single newline.
      splitAt = remaining.lastIndexOf("\n", WHATSAPP_MAX_LENGTH);
    }
    if (splitAt < WHATSAPP_MAX_LENGTH / 2) {
      // No good line break — try space.
      splitAt = remaining.lastIndexOf(" ", WHATSAPP_MAX_LENGTH);
    }
    if (splitAt < WHATSAPP_MAX_LENGTH / 2) {
      // Hard split.
      splitAt = WHATSAPP_MAX_LENGTH;
    }

    chunks.push(remaining.slice(0, splitAt));
    remaining = remaining.slice(splitAt).trimStart();
  }

  if (chunks.length > 1) {
    return chunks.map((c, i) => `(${i + 1}/${chunks.length})\n${c}`);
  }
  return chunks;
}

export async function sendText(config: EvolutionConfig, phone: string, text: string): Promise<void> {
  const chunks = splitMessage(text);

  for (const chunk of chunks) {
    const url = `${config.apiUrl}/message/sendText/${config.instance}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: config.apiKey },
      body: JSON.stringify({ number: phone, text: chunk }),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      log.error("evolution.send_failed", { phone: phone.slice(-4), status: res.status, detail });
      throw new Error(`Evolution API sendText failed: ${res.status}`);
    }
  }
}

export async function sendDocument(
  config: EvolutionConfig,
  phone: string,
  media: string,
  fileName: string,
  caption?: string,
): Promise<void> {
  const url = `${config.apiUrl}/message/sendMedia/${config.instance}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: config.apiKey },
    body: JSON.stringify({ number: phone, mediatype: "document", media, fileName, caption }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    log.error("evolution.send_document_failed", { phone: phone.slice(-4), status: res.status, detail });
    throw new Error(`Evolution API sendMedia failed: ${res.status}`);
  }
}
