import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { buildSystemPrompt } from "@/lib/agents/registry";
import { routeRequest } from "@/lib/agents/router";
import { summariseRuleset } from "@/lib/academic/ruleset";
import { loadActiveRuleset } from "@/lib/academic/active-ruleset";
import { retrieveSources } from "@/lib/knowledge/retrieve.server";
import { getLlmProvider, ProviderUnavailableError, type ChatTurn } from "@/lib/ai";
import { downloadMedia, sendDocument, sendText, type DocumentInfo, type EvolutionConfig } from "./evolution";
import { log } from "@/lib/log";

const HISTORY_LIMIT = 30;
const MAX_DOC_BYTES = 10 * 1024 * 1024; // 10 MB

interface HandleMessageInput {
  phone: string;
  text: string;
  pushName: string | null;
  messageId: string;
  institutionId: string;
  document?: DocumentInfo | null;
}

/**
 * Process an inbound WhatsApp message end-to-end:
 * resolve contact → resolve conversation → route via JARVIS → call LLM → send reply.
 */
export async function handleWhatsAppMessage(
  supabase: SupabaseClient<Database>,
  config: EvolutionConfig,
  input: HandleMessageInput,
): Promise<void> {
  const { phone, text, pushName, institutionId } = input;

  // 1. Verify institution exists.
  const { data: institution } = await supabase
    .from("institutions")
    .select("id, name")
    .eq("id", institutionId)
    .single();
  if (!institution) {
    log.error("whatsapp.institution_not_found", { institutionId });
    return;
  }

  // 2. Find or create WhatsApp contact.
  let contact = await findContact(supabase, institutionId, phone);
  if (!contact) {
    const { data, error } = await supabase
      .from("whatsapp_contacts")
      .insert({ institution_id: institutionId, phone, display_name: pushName })
      .select("id")
      .single();
    if (error || !data) {
      log.error("whatsapp.contact_create_failed", { phone: phone.slice(-4), err: error });
      return;
    }
    contact = { id: data.id, displayName: pushName };
  } else if (pushName && !contact.displayName) {
    // Update display name if we now have one.
    await supabase
      .from("whatsapp_contacts")
      .update({ display_name: pushName, updated_at: new Date().toISOString() })
      .eq("id", contact.id);
  }

  // 3. Find or create conversation (most recent for this contact).
  let conversationId = await findActiveConversation(supabase, contact!.id);
  if (!conversationId) {
    const { data, error } = await supabase
      .from("whatsapp_conversations")
      .insert({
        institution_id: institutionId,
        contact_id: contact!.id,
        agent_id: "jarvis",
        title: text.slice(0, 80),
      })
      .select("id")
      .single();
    if (error || !data) {
      log.error("whatsapp.conversation_create_failed", { err: error });
      return;
    }
    conversationId = data.id;
  }

  // 4. Extract document text if a file was attached.
  let documentText: string | null = null;
  if (input.document) {
    try {
      await sendText(config, phone, "📄 Received your document. Analyzing...");
      const media = await downloadMedia(config, input.messageId);
      if (media && media.data.byteLength <= MAX_DOC_BYTES) {
        const mime = media.mimetype;
        if (mime === "application/pdf") {
          const { extractText: extractPdf, getDocumentProxy } = await import("unpdf");
          const pdf = await getDocumentProxy(new Uint8Array(media.data));
          const { text: pages } = await extractPdf(pdf, { mergePages: false });
          documentText = (Array.isArray(pages) ? pages : [pages]).join("\n\n");
        } else if (
          mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
          mime === "application/msword"
        ) {
          const mammoth = await import("mammoth");
          const result = await mammoth.extractRawText({ buffer: Buffer.from(media.data) });
          documentText = result.value;
        }
      } else if (media && media.data.byteLength > MAX_DOC_BYTES) {
        await sendText(config, phone, "The file is too large (max 10 MB). Please send a smaller file.");
        return;
      }
    } catch (err) {
      log.error("whatsapp.document_extract_failed", { err, phone: phone.slice(-4) });
      await sendText(config, phone, "I couldn't read the document. Please make sure it's a valid PDF or DOCX file.");
      return;
    }
  }

  // Build the full message: user text + extracted document content.
  const fullMessage = documentText
    ? `${text}\n\n--- UPLOADED DOCUMENT CONTENT ---\n${documentText.slice(0, 30000)}`
    : text;

  // 5. Store the user message.
  await supabase.from("whatsapp_messages").insert({
    conversation_id: conversationId,
    institution_id: institutionId,
    role: "user",
    content: fullMessage,
    metadata: {
      phone: phone.slice(-4),
      messageId: input.messageId,
      hasDocument: !!input.document,
      documentName: input.document?.fileName ?? null,
    },
  });

  // 6. Load conversation history.
  const { data: history } = await supabase
    .from("whatsapp_messages")
    .select("role, content")
    .eq("conversation_id", conversationId)
    .in("role", ["user", "assistant"])
    .order("created_at", { ascending: false })
    .limit(HISTORY_LIMIT);

  const turns: ChatTurn[] = (history ?? [])
    .reverse()
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));
  while (turns.length > 0 && turns[0]!.role !== "user") turns.shift();

  // 7. Route through JARVIS (use document content for better routing).
  const routingText = documentText ? `${text} table 4 course information` : text;
  const routing = routeRequest(routingText);
  const effectiveAgent = routing.agentId;

  // 7. Build system prompt with context.
  const [active, sources] = await Promise.all([
    loadActiveRuleset(supabase, institutionId),
    retrieveSources(supabase, institutionId, text),
  ]);

  const system = buildSystemPrompt(effectiveAgent, {
    rulesetSummary: summariseRuleset(active.ruleset),
    institutionContext: [
      `Institution: ${institution.name}.`,
      `Channel: WhatsApp. User: ${pushName ?? "Unknown"} (${phone.slice(-4)}).`,
      `Keep responses concise — this is a mobile chat interface.`,
      sources.block,
    ]
      .filter(Boolean)
      .join("\n"),
    delegatedBy: effectiveAgent !== "jarvis" ? "jarvis" : undefined,
  });

  // 8. Call LLM and collect full response.
  let reply: string;
  try {
    const provider = getLlmProvider();
    let full = "";
    for await (const event of provider.streamChat({ system, messages: turns })) {
      if (event.type === "text") full += event.text;
    }
    reply = full.trim() || "I was unable to generate a response. Please try again.";
  } catch (err) {
    if (err instanceof ProviderUnavailableError) {
      reply = "AI service is not configured. Please contact your administrator.";
    } else {
      log.error("whatsapp.llm_error", { err, agent: effectiveAgent });
      reply = "I encountered an error processing your message. Please try again.";
    }
  }

  // 9. Store the assistant message.
  await supabase.from("whatsapp_messages").insert({
    conversation_id: conversationId,
    institution_id: institutionId,
    role: "assistant",
    agent_id: effectiveAgent,
    content: reply,
    metadata: {
      rulesetId: active.id,
      sources: sources.refs.map((r) => ({ ...r })),
      routingReason: routing.reason,
    },
  });

  await supabase
    .from("whatsapp_conversations")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", conversationId);

  // 10. Send reply back via WhatsApp.
  // Detect PDF generation request: either from document analysis or [GENERATE_PDF] tag.
  const wantsPdf = reply.includes("[GENERATE_PDF]") || (input.document && reply.length > 500);
  const cleanReply = reply.replace(/\[GENERATE_PDF\]/g, "").trim();

  try {
    if (wantsPdf) {
      const summary = cleanReply.length > 4000
        ? cleanReply.slice(0, 3900) + "\n\n_[Full report attached as PDF]_"
        : cleanReply;
      await sendText(config, phone, summary);

      try {
        const docName = input.document?.fileName ?? "coursefile";
        const pdfBase64 = await generateReplyPdf(cleanReply, docName, effectiveAgent);
        const fileName = `Coursefile_Report_${new Date().toISOString().slice(0, 10)}.pdf`;
        await sendDocument(config, phone, pdfBase64, fileName, "📋 coursefile.ai report");
      } catch (pdfErr) {
        log.error("whatsapp.pdf_generation_failed", { err: pdfErr });
      }
    } else {
      await sendText(config, phone, cleanReply);
    }
  } catch (err) {
    log.error("whatsapp.send_failed", { err, phone: phone.slice(-4) });
    throw err;
  }

  log.info("whatsapp.handled", {
    phone: phone.slice(-4),
    agent: effectiveAgent,
    routing: routing.reason,
    replyLength: reply.length,
  });
}

// ---------------------------------------------------------------------------
// PDF generation (minimal, text-only report)
// ---------------------------------------------------------------------------

async function generateReplyPdf(content: string, documentName: string, agentId: string): Promise<string> {
  const title = `Table 4 Review Report`;
  const date = new Date().toISOString().slice(0, 10);
  const header = `${title}\nDocument: ${documentName}\nReviewed by: ${agentId.toUpperCase()}\nDate: ${date}\n${"─".repeat(60)}`;
  const fullText = `${header}\n\n${content}`;

  // Wrap text to ~80 chars per line for PDF.
  const lines = fullText.split("\n").flatMap((line) => {
    if (line.length <= 80) return [line];
    const wrapped: string[] = [];
    let remaining = line;
    while (remaining.length > 80) {
      let breakAt = remaining.lastIndexOf(" ", 80);
      if (breakAt < 40) breakAt = 80;
      wrapped.push(remaining.slice(0, breakAt));
      remaining = remaining.slice(breakAt).trimStart();
    }
    if (remaining) wrapped.push(remaining);
    return wrapped;
  });

  // Build minimal PDF (PDF 1.4, Courier text on A4 pages).
  const fontSize = 10;
  const lineHeight = 14;
  const margin = 50;
  const pageHeight = 842;
  const pageWidth = 595;
  const linesPerPage = Math.floor((pageHeight - 2 * margin) / lineHeight);

  const pages: string[][] = [];
  for (let i = 0; i < lines.length; i += linesPerPage) {
    pages.push(lines.slice(i, i + linesPerPage));
  }

  // Pre-compute page object IDs: each page needs a content obj + page obj.
  // IDs: 1=Catalog, 2=Pages, 3=Font, then 4,5 for page 1, 6,7 for page 2, etc.
  const pageObjIds = pages.map((_, i) => 4 + i * 2 + 1);

  const xref: number[] = [];
  let pdf = "%PDF-1.4\n";
  const addObj = (s: string) => { xref.push(pdf.length); pdf += s; };

  addObj("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  addObj(`2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>\nendobj\n`);
  addObj("3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n");

  for (let p = 0; p < pages.length; p++) {
    const contentId = 4 + p * 2;
    const pageId = 4 + p * 2 + 1;
    const escaped = pages[p]!.map((l) =>
      l.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)")
    );
    const textOps = escaped
      .map((l, i) => `1 0 0 1 ${margin} ${pageHeight - margin - i * lineHeight} Tm (${l}) Tj`)
      .join("\n");
    const stream = `BT\n/F1 ${fontSize} Tf\n${textOps}\nET`;
    addObj(`${contentId} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`);
    addObj(`${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Contents ${contentId} 0 R /Resources << /Font << /F1 3 0 R >> >> >>\nendobj\n`);
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${xref.length + 1}\n0000000000 65535 f \n`;
  for (const offset of xref) {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${xref.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return Buffer.from(pdf).toString("base64");
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function findContact(
  supabase: SupabaseClient<Database>,
  institutionId: string,
  phone: string,
): Promise<{ id: string; displayName: string | null } | null> {
  const { data } = await supabase
    .from("whatsapp_contacts")
    .select("id, display_name")
    .eq("institution_id", institutionId)
    .eq("phone", phone)
    .maybeSingle();
  if (!data) return null;
  return { id: data.id, displayName: data.display_name };
}

async function findActiveConversation(
  supabase: SupabaseClient<Database>,
  contactId: string,
): Promise<string | null> {
  const { data } = await supabase
    .from("whatsapp_conversations")
    .select("id")
    .eq("contact_id", contactId)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.id ?? null;
}
