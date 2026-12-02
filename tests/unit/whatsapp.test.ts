import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { parseWebhookPayload, splitMessage, verifyWebhookSignature } from "@/lib/whatsapp/evolution";

describe("Evolution API webhook parsing", () => {
  const makePayload = (overrides: Record<string, unknown> = {}) => ({
    event: "messages.upsert",
    instance: "coursefile",
    data: {
      key: { remoteJid: "60123456789@s.whatsapp.net", fromMe: false, id: "MSG001" },
      message: { conversation: "Hello JARVIS, help me with Table 4" },
      pushName: "Ahmad",
      messageTimestamp: 1733100000,
      ...overrides,
    },
  });

  it("parses a valid text message", () => {
    const result = parseWebhookPayload(makePayload());
    expect(result).not.toBeNull();
    expect(result!.phone).toBe("60123456789");
    expect(result!.text).toBe("Hello JARVIS, help me with Table 4");
    expect(result!.pushName).toBe("Ahmad");
    expect(result!.messageId).toBe("MSG001");
  });

  it("parses an extendedTextMessage", () => {
    const result = parseWebhookPayload({
      event: "messages.upsert",
      instance: "coursefile",
      data: {
        key: { remoteJid: "60198765432@s.whatsapp.net", fromMe: false, id: "MSG002" },
        message: { extendedTextMessage: { text: "What is CLO mapping?" } },
        pushName: "Siti",
        messageTimestamp: 1733100001,
      },
    });
    expect(result).not.toBeNull();
    expect(result!.text).toBe("What is CLO mapping?");
    expect(result!.phone).toBe("60198765432");
  });

  it("ignores fromMe messages (echoes)", () => {
    const payload = makePayload();
    (payload.data.key as Record<string, unknown>).fromMe = true;
    expect(parseWebhookPayload(payload)).toBeNull();
  });

  it("ignores non-messages.upsert events", () => {
    expect(parseWebhookPayload({ event: "connection.update", data: {} })).toBeNull();
  });

  it("ignores group messages", () => {
    const payload = makePayload();
    (payload.data.key as Record<string, unknown>).remoteJid = "12345@g.us";
    expect(parseWebhookPayload(payload)).toBeNull();
  });

  it("ignores messages without text", () => {
    const payload = makePayload();
    payload.data.message = { imageMessage: { url: "https://example.com/img.jpg" } } as never;
    expect(parseWebhookPayload(payload)).toBeNull();
  });

  it("ignores empty/whitespace text", () => {
    const payload = makePayload();
    payload.data.message = { conversation: "   " };
    expect(parseWebhookPayload(payload)).toBeNull();
  });

  it("returns null for null/undefined input", () => {
    expect(parseWebhookPayload(null)).toBeNull();
    expect(parseWebhookPayload(undefined)).toBeNull();
    expect(parseWebhookPayload("string")).toBeNull();
  });

  it("handles missing pushName gracefully", () => {
    const result = parseWebhookPayload({
      event: "messages.upsert",
      instance: "coursefile",
      data: {
        key: { remoteJid: "60123456789@s.whatsapp.net", fromMe: false, id: "MSG003" },
        message: { conversation: "Hello" },
        messageTimestamp: 1733100000,
      },
    });
    expect(result).not.toBeNull();
    expect(result!.pushName).toBeNull();
  });
});

describe("splitMessage", () => {
  it("returns a single chunk for short messages", () => {
    const result = splitMessage("Hello!");
    expect(result).toEqual(["Hello!"]);
  });

  it("splits long messages at paragraph boundaries", () => {
    const para1 = "A".repeat(2000);
    const para2 = "B".repeat(2000);
    const para3 = "C".repeat(500);
    const text = `${para1}\n\n${para2}\n\n${para3}`;
    const chunks = splitMessage(text);
    expect(chunks.length).toBeGreaterThan(1);
    // Every chunk should be within WhatsApp's limit (plus prefix overhead).
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(4200); // 4096 + numbering prefix
    }
  });

  it("numbers multi-part messages", () => {
    const text = "A".repeat(5000);
    const chunks = splitMessage(text);
    expect(chunks.length).toBe(2);
    expect(chunks[0]).toMatch(/^\(1\/2\)/);
    expect(chunks[1]).toMatch(/^\(2\/2\)/);
  });

  it("handles exact boundary length", () => {
    const text = "A".repeat(4096);
    expect(splitMessage(text)).toEqual([text]);
  });
});

describe("verifyWebhookSignature", () => {
  it("accepts a valid HMAC-SHA256 signature", () => {
    const secret = "test-secret-123";
    const payload = '{"event":"messages.upsert"}';
    const signature = createHmac("sha256", secret).update(payload).digest("hex");
    expect(verifyWebhookSignature(payload, signature, secret)).toBe(true);
  });

  it("rejects an invalid signature", () => {
    expect(verifyWebhookSignature('{"data":"test"}', "invalidsignature", "secret")).toBe(false);
  });

  it("rejects mismatched length signatures without throwing", () => {
    expect(verifyWebhookSignature("payload", "short", "secret")).toBe(false);
  });
});
