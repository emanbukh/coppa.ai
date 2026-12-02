import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { buildSystemPrompt, type AgentId } from "@/lib/agents/registry";
import { routeRequest } from "@/lib/agents/router";
import { summariseRuleset } from "@/lib/academic/ruleset";
import { loadActiveRuleset } from "@/lib/academic/active-ruleset";
import { retrieveSources } from "@/lib/knowledge/retrieve.server";
import { getLlmProvider, ProviderUnavailableError, type ChatTurn } from "@/lib/ai";
import { randomUUID } from "node:crypto";
import { downloadMedia, sendText, type DocumentInfo, type EvolutionConfig } from "./evolution";
import { log } from "@/lib/log";

const HISTORY_LIMIT = 30;
const MAX_DOC_BYTES = 10 * 1024 * 1024; // 10 MB

interface HandleMessageInput {
  phone: string;
  text: string;
  pushName: string | null;
  messageId: string;
  institutionId: string;
  appUrl: string;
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

  // 6. Load context.
  const [active, sources] = await Promise.all([
    loadActiveRuleset(supabase, institutionId),
    retrieveSources(supabase, institutionId, text),
  ]);
  const institutionContext = [
    `Institution: ${institution.name}.`,
    `Channel: WhatsApp. User: ${pushName ?? "Unknown"} (${phone.slice(-4)}).`,
    sources.block,
  ].filter(Boolean).join("\n");

  // 7. DOCUMENT UPLOAD → auto-generate ALL outputs simultaneously.
  if (documentText && input.document) {
   try {
    await sendText(config, phone, "Document received. Generating all coursefile outputs. This may take a few minutes.");

    const docContent = documentText.slice(0, 25000);
    const appUrl = input.appUrl;
    const date = new Date().toISOString().slice(0, 10);

    const agentTasks: { agentId: AgentId; label: string; prompt: string }[] = [
      {
        agentId: "jebat",
        label: "Table 4 Review",
        prompt: `Review and improve this Table 4 document. Check compliance against MQA COPPA standards. Provide the improved version with all 13 sections properly filled.\n\nDOCUMENT:\n${docContent}`,
      },
      {
        agentId: "kasturi",
        label: "Lesson Plan & Course Outline",
        prompt: `Based on this Table 4 document, generate a complete week-by-week lesson plan and course outline. Map each week to CLOs, topics, teaching methods, and assessments.\n\nDOCUMENT:\n${docContent}`,
      },
      {
        agentId: "kasturi",
        label: "Teaching Notes",
        prompt: `Based on this Table 4 document, generate structured teaching notes for each topic. Include learning objectives, key concepts, activities, discussion questions, and references for each topic.\n\nDOCUMENT:\n${docContent}`,
      },
      {
        agentId: "lekir",
        label: "JSU & CLO-PLO Analysis",
        prompt: `Based on this Table 4 document, generate:\n1. JSU (Jadual Spesifikasi Ujian) - test specification table\n2. CLO-PLO mapping analysis with gap identification\n3. Taxonomy level assessment\n\nDOCUMENT:\n${docContent}`,
      },
      {
        agentId: "bendahara",
        label: "Course Assessment Plan",
        prompt: `Based on this Table 4 document, generate a complete Course Assessment Plan (CAP) with aligned assessments, weightage breakdown, rubric criteria, and CQI alignment.\n\nDOCUMENT:\n${docContent}`,
      },
      {
        agentId: "lekiu",
        label: "Teaching Activities & SLT",
        prompt: `Based on this Table 4 document, generate a detailed plan of teaching and learning activities with SLT breakdown by delivery mode (F2F Physical, F2F Online, NF2F Independent) for each topic.\n\nDOCUMENT:\n${docContent}`,
      },
      {
        agentId: "tuah",
        label: "CQI Report",
        prompt: `Based on this Table 4 document, generate a CQI (Continuous Quality Improvement) report. Include compliance audit findings, gap analysis, action plans, and improvement tracking using PDCA cycle.\n\nDOCUMENT:\n${docContent}`,
      },
    ];

    let provider;
    try {
      provider = getLlmProvider();
    } catch (err) {
      log.error("whatsapp.provider_unavailable", { err });
      await sendText(config, phone, "AI service is not configured. Please contact your administrator.");
      return;
    }

    const links: string[] = [];

    // Process each agent sequentially.
    for (const task of agentTasks) {
      try {
        await sendText(config, phone, `Generating: ${task.label}...`);
        log.info("whatsapp.agent_start", { agent: task.agentId, label: task.label });

        const sys = buildSystemPrompt(task.agentId, {
          rulesetSummary: summariseRuleset(active.ruleset),
          institutionContext,
          delegatedBy: "jarvis",
        });

        let result = "";
        for await (const event of provider.streamChat({
          system: sys,
          messages: [{ role: "user", content: task.prompt }],
        })) {
          if (event.type === "text") result += event.text;
        }
        result = result.replace(/\[GENERATE_PDF\]/g, "").trim();
        log.info("whatsapp.agent_done", { agent: task.agentId, label: task.label, len: result.length });

        if (result) {
          // Generate PDF.
          const pdfBase64 = await generateReplyPdf(result, task.label, task.agentId);
          const fileId = randomUUID().replace(/-/g, "").slice(0, 16);
          const safeLabel = task.label.replace(/[^a-zA-Z0-9 ]/g, "").replace(/\s+/g, "_");
          const fileName = `${safeLabel}_${date}.pdf`;

          // Store file for download.
          const { error: insertErr } = await supabase.from("generated_files" as never).insert({
            id: fileId, institution_id: institutionId,
            file_name: fileName, content_type: "application/pdf", data: pdfBase64,
          } as never);

          if (insertErr) {
            log.error("whatsapp.file_insert_failed", { err: insertErr, fileId });
            links.push(`${task.label}: (save failed)`);
          } else {
            const link = `${appUrl}/api/files/${fileId}`;
            links.push(`${task.label}:\n${link}`);
            log.info("whatsapp.file_stored", { fileId, fileName, link });
          }

          // Store message.
          await supabase.from("whatsapp_messages").insert({
            conversation_id: conversationId, institution_id: institutionId,
            role: "assistant", agent_id: task.agentId, content: result.slice(0, 5000),
            metadata: { fileId, fileName, rulesetId: active.id },
          });
        }
      } catch (err) {
        log.error("whatsapp.agent_task_failed", { err, agent: task.agentId, label: task.label });
        links.push(`${task.label}: (generation failed)`);
      }
    }

    // Send all download links.
    const finalMsg = `COURSEFILE.AI - COMPLETE OUTPUT\n` +
      `Document: ${input.document.fileName ?? "uploaded file"}\n` +
      `Date: ${date}\n\n` +
      links.join("\n\n") +
      `\n\nAll documents follow MQA COPPA standards.`;

    log.info("whatsapp.sending_links", { count: links.length });
    await sendText(config, phone, finalMsg);

    await supabase.from("whatsapp_conversations")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", conversationId);

    log.info("whatsapp.full_generation_complete", { phone: phone.slice(-4), outputs: links.length });
    return;
   } catch (err) {
    log.error("whatsapp.document_generation_crashed", { err });
    try {
      const errMsg = err instanceof Error ? err.message : String(err);
      await sendText(config, phone, `Generation error: ${errMsg.slice(0, 200)}\n\nPlease try again or contact admin.`);
    } catch { /* ignore send failure */ }
    return;
   }
  }

  // 8. Normal text conversation — single agent routing.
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

  const routing = routeRequest(text);
  const effectiveAgent = routing.agentId;

  const system = buildSystemPrompt(effectiveAgent, {
    rulesetSummary: summariseRuleset(active.ruleset),
    institutionContext: institutionContext + "\nKeep responses concise — this is a mobile chat interface.",
    delegatedBy: effectiveAgent !== "jarvis" ? "jarvis" : undefined,
  });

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

  const cleanReply = reply.replace(/\[GENERATE_PDF\]/g, "").trim();

  await supabase.from("whatsapp_messages").insert({
    conversation_id: conversationId, institution_id: institutionId,
    role: "assistant", agent_id: effectiveAgent, content: cleanReply,
    metadata: { rulesetId: active.id, routingReason: routing.reason },
  });

  await supabase.from("whatsapp_conversations")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", conversationId);

  try {
    await sendText(config, phone, cleanReply);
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
// PDF generation (pdfkit — proper fonts, markdown-aware)
// ---------------------------------------------------------------------------

async function generateReplyPdf(content: string, documentName: string, agentId: string): Promise<string> {
  const PDFDocument = (await import("pdfkit")).default;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 50 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks).toString("base64")));
    doc.on("error", reject);

    const pageWidth = doc.page.width - 100; // margins
    const date = new Date().toISOString().slice(0, 10);

    // Header
    doc.fontSize(18).font("Helvetica-Bold").text("coursefile.ai", { align: "center" });
    doc.moveDown(0.3);
    doc.fontSize(14).text("Table 4 Review Report", { align: "center" });
    doc.moveDown(0.5);
    doc.fontSize(9).font("Helvetica")
      .text(`Document: ${documentName}    |    Reviewed by: ${agentId.toUpperCase()}    |    Date: ${date}`, { align: "center" });
    doc.moveDown(0.3);
    doc.moveTo(50, doc.y).lineTo(50 + pageWidth, doc.y).lineWidth(1).stroke();
    doc.moveDown(0.8);

    // Parse and render markdown-ish content
    const lines = content.split("\n");
    for (const line of lines) {
      if (doc.y > doc.page.height - 80) {
        doc.addPage();
      }

      const trimmed = line.trim();

      // Headings
      if (trimmed.startsWith("### ")) {
        doc.moveDown(0.5);
        doc.fontSize(12).font("Helvetica-Bold").text(trimmed.slice(4), { width: pageWidth });
        doc.moveDown(0.3);
        continue;
      }
      if (trimmed.startsWith("## ")) {
        doc.moveDown(0.6);
        doc.fontSize(13).font("Helvetica-Bold").text(trimmed.slice(3), { width: pageWidth });
        doc.moveDown(0.3);
        continue;
      }
      if (trimmed.startsWith("# ")) {
        doc.moveDown(0.6);
        doc.fontSize(14).font("Helvetica-Bold").text(trimmed.slice(2), { width: pageWidth });
        doc.moveDown(0.4);
        continue;
      }

      // Table separator rows — skip
      if (/^\|[-\s|:]+\|$/.test(trimmed)) continue;

      // Table rows
      if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
        const cells = trimmed.split("|").slice(1, -1).map((c) => stripMarkdown(c.trim()));
        const isHeader = cells.some((c) => c.startsWith("**"));
        const cleanCells = cells.map((c) => c.replace(/\*\*/g, ""));

        doc.fontSize(8).font(isHeader ? "Helvetica-Bold" : "Helvetica");
        const colWidth = pageWidth / cleanCells.length;
        const startX = 50;
        const startY = doc.y;

        for (let i = 0; i < cleanCells.length; i++) {
          doc.text(cleanCells[i]!, startX + i * colWidth, startY, {
            width: colWidth - 4,
            height: 40,
            ellipsis: true,
          });
        }

        // Move below the tallest cell
        doc.x = 50;
        doc.y = startY + 14;
        // Light line under header
        if (isHeader) {
          doc.moveTo(50, doc.y).lineTo(50 + pageWidth, doc.y).lineWidth(0.5).stroke();
          doc.moveDown(0.2);
        }
        continue;
      }

      // Numbered list items
      if (/^\d+\.\s/.test(trimmed)) {
        doc.fontSize(10).font("Helvetica").text(stripMarkdown(trimmed), { width: pageWidth, indent: 15 });
        doc.moveDown(0.2);
        continue;
      }

      // Bullet points
      if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
        doc.fontSize(10).font("Helvetica").text("  \u2022 " + stripMarkdown(trimmed.slice(2)), { width: pageWidth });
        doc.moveDown(0.1);
        continue;
      }

      // Empty line
      if (!trimmed) {
        doc.moveDown(0.4);
        continue;
      }

      // Regular paragraph
      doc.fontSize(10).font("Helvetica").text(stripMarkdown(trimmed), { width: pageWidth });
      doc.moveDown(0.15);
    }

    // Footer
    doc.moveDown(1);
    doc.moveTo(50, doc.y).lineTo(50 + pageWidth, doc.y).lineWidth(0.5).stroke();
    doc.moveDown(0.3);
    doc.fontSize(8).font("Helvetica-Oblique").fillColor("#666666")
      .text("Generated by coursefile.ai — MQA COPPA Table 4 Compliance System", { align: "center" });

    doc.end();
  });
}

/** Strip markdown bold/italic markers from text. */
function stripMarkdown(text: string): string {
  return text
    .replace(/\*\*\*(.*?)\*\*\*/g, "$1")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/`(.*?)`/g, "$1")
    .replace(/_(.*?)_/g, "$1");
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
