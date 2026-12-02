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
        label: "1. Table 4 Review & Improvement",
        prompt: `Review and improve this Table 4 document. Check compliance against MQA COPPA standards. Provide the improved version with all 13 sections properly filled. Follow IUC standards strictly.\n\nDOCUMENT:\n${docContent}`,
      },
      {
        agentId: "kasturi",
        label: "2. Course Outline & Lesson Plan",
        prompt: `Based on this Table 4 document, generate a complete Course Outline, Lesson Plan and Assessment Brief following the IUC standard format EXACTLY. Include: Course Information, Synopsis, CLO Mapping, 14-week Lesson Plan, Assessment Summary, and Assessment Briefs with rubrics.\n\nDOCUMENT:\n${docContent}`,
      },
      {
        agentId: "kasturi",
        label: "3. Teaching Notes",
        prompt: `Based on this Table 4 document, generate structured teaching notes for each of the 14 weeks. For each week include: topic title, learning objectives, key concepts and theories, teaching activities, discussion questions, and references.\n\nDOCUMENT:\n${docContent}`,
      },
      {
        agentId: "lekir",
        label: "4. JSU & CLO-PLO Analysis",
        prompt: `Based on this Table 4 document, generate a complete JSU and CLO-PLO Analysis following the IUC standard format. Include: Executive Summary with key metrics, CLO-PLO Mapping table, Assessment Framework and Mark Allocation, CLO-PLO Coverage Analysis, Detailed Assessment-to-CLO Mapping (A1, A2, A2P, A3), and Conclusion.\n\nDOCUMENT:\n${docContent}`,
      },
      {
        agentId: "bendahara",
        label: "5. Course Assessment Plan (CAP)",
        prompt: `Based on this Table 4 document, generate a complete Course Assessment Plan following the IUC CAP standard format. Include all 11 chapters: Assessment Governance, Course Information, Constructive Alignment, Assessment Blueprint, Analytic Rubrics for each assessment, Blueprint by CLO, PLO Measurement, Marker Calibration, Internal Moderation, External Moderation, Sample Student Evidence.\n\nDOCUMENT:\n${docContent}`,
      },
      {
        agentId: "lekiu",
        label: "6. Teaching Activities Proposal",
        prompt: `Based on this Table 4 document, generate a Proposal for Teaching and Learning Activities following the IUC standard format. Include: Proposal Overview with summary, Rationale and Course Context with CLO-Activity table, Current Lesson Plan Review gap analysis, Proposed Activity Design (4-column matrix), and Proposed Weekly Activities for all 14 weeks with specific named activities, expected evidence, and suggested tools.\n\nDOCUMENT:\n${docContent}`,
      },
      {
        agentId: "tuah",
        label: "7. CQI Report",
        prompt: `Based on this Table 4 document, generate a Continuous Quality Improvement Report following the IUC CQI standard format. Include: Executive Summary with key metrics (class mean, pass rate, CLOs attained), CLO-PLO Mapping with coverage analysis, Student Performance Summary, CLO Attainment Results with 65% benchmark, Rubric-Level Findings per assessment, and CQI Action Plan using PDCA cycle.\n\nDOCUMENT:\n${docContent}`,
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
    const pdfFormatInstruction = `\n\nIMPORTANT OUTPUT FORMAT: This output will be converted to a professional PDF document. Use proper formatting:
- Use ## for chapter/section headings (e.g. ## 1. Executive Summary)
- Use ### for subsections
- Use markdown tables with | pipes | for all data tables
- Use numbered lists (1. 2. 3.) for sequential items
- Use - dashes for bullet points
- Structure content with clear sections, not just paragraphs
- Include IUC header: "INNOVATIVE UNIVERSITY COLLEGE" and "MASTER OF BUSINESS ADMINISTRATION (MBA)"
- Follow the exact document structure from your instructions`;

    // Process each agent sequentially.
    for (const task of agentTasks) {
      try {
        await sendText(config, phone, `Generating: ${task.label}...`);
        log.info("whatsapp.agent_start", { agent: task.agentId, label: task.label });

        // For PDF generation: no self-introduction, use structured output.
        const sys = buildSystemPrompt(task.agentId, {
          rulesetSummary: summariseRuleset(active.ruleset),
          institutionContext: institutionContext + "\nThis output is for a PDF document. Use markdown headings (##, ###), tables, and structured formatting. Do NOT introduce yourself or greet the user. Start directly with the document content.",
        });

        let result = "";
        for await (const event of provider.streamChat({
          system: sys,
          messages: [{ role: "user", content: task.prompt + pdfFormatInstruction }],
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
        const numCols = cleanCells.length;
        const colWidth = pageWidth / numCols;
        const fontSize = numCols > 4 ? 7 : 8;
        const startX = 50;

        // Check if we need a new page (estimate max row height).
        if (doc.y > doc.page.height - 100) doc.addPage();
        const startY = doc.y;

        doc.fontSize(fontSize).font(isHeader ? "Helvetica-Bold" : "Helvetica");

        // Measure the height each cell needs by computing wrapped text height.
        let maxCellHeight = 12;
        for (let i = 0; i < numCols; i++) {
          const cellText = cleanCells[i] ?? "";
          const h = doc.heightOfString(cellText, { width: colWidth - 8 });
          if (h > maxCellHeight) maxCellHeight = h;
        }
        maxCellHeight = Math.min(maxCellHeight + 4, 80); // cap at 80px per row

        // Draw cell backgrounds for header.
        if (isHeader) {
          doc.save();
          doc.rect(startX, startY, pageWidth, maxCellHeight).fill("#f0f0f0");
          doc.restore();
          doc.fillColor("#000000");
        }

        // Render each cell with proper wrapping.
        for (let i = 0; i < numCols; i++) {
          doc.fontSize(fontSize).font(isHeader ? "Helvetica-Bold" : "Helvetica");
          doc.text(cleanCells[i] ?? "", startX + i * colWidth + 4, startY + 2, {
            width: colWidth - 8,
            height: maxCellHeight - 2,
            lineBreak: true,
          });
        }

        // Draw row border.
        doc.save();
        doc.moveTo(startX, startY + maxCellHeight).lineTo(startX + pageWidth, startY + maxCellHeight)
          .lineWidth(0.3).strokeColor("#cccccc").stroke();
        // Draw column dividers.
        for (let i = 1; i < numCols; i++) {
          doc.moveTo(startX + i * colWidth, startY).lineTo(startX + i * colWidth, startY + maxCellHeight)
            .lineWidth(0.2).stroke();
        }
        doc.restore();
        doc.strokeColor("#000000");

        doc.x = startX;
        doc.y = startY + maxCellHeight;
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
