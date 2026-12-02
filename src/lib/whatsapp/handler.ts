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
    const pdfFormatInstruction = `\n\nCRITICAL OUTPUT FORMAT RULES (override all other style rules):
This output will be rendered as a professional PDF. You MUST use markdown:

1. EVERY section heading MUST start with ## (e.g. ## 1. Course Information)
2. EVERY subsection MUST start with ### (e.g. ### 1.1 Course Synopsis)
3. ALL tabular data MUST use markdown pipe tables:
   | Column 1 | Column 2 | Column 3 |
   |----------|----------|----------|
   | data     | data     | data     |
4. Use - for bullet points, 1. 2. 3. for numbered lists
5. Do NOT write plain text section labels like "SECTION 01:" — use ## SECTION 01: instead
6. Do NOT skip the ## for any heading
7. Tables MUST have header row, separator row, and data rows with | at start and end of each row`;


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

// IUC brand colors
const IUC_NAVY = "#1B2A4A";
const IUC_TEAL = "#2E7D8C";
const IUC_GOLD = "#C8A951";
const IUC_LIGHT_BG = "#F4F6F9";
const IUC_TABLE_HEADER = "#2E5984";

async function generateReplyPdf(content: string, documentName: string, agentId: string): Promise<string> {
  const PDFDocument = (await import("pdfkit")).default;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margins: { top: 60, bottom: 60, left: 55, right: 55 } });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks).toString("base64")));
    doc.on("error", reject);

    const pw = doc.page.width - 110;
    const date = new Date().toISOString().slice(0, 10);
    const mx = 55; // margin x
    let pageNum = 0;

    // Add page header/footer to every page.
    const addPageDecor = () => {
      pageNum++;
      // Top bar
      doc.save();
      doc.rect(0, 0, doc.page.width, 8).fill(IUC_NAVY);
      doc.rect(0, 8, doc.page.width, 3).fill(IUC_GOLD);
      doc.restore();
      // Page header text
      doc.save();
      doc.fontSize(7).font("Helvetica").fillColor("#888888");
      doc.text("INNOVATIVE UNIVERSITY COLLEGE", mx, 18, { width: pw / 2 });
      doc.text("MASTER OF BUSINESS ADMINISTRATION (MBA)", mx + pw / 2, 18, { width: pw / 2, align: "right" });
      doc.restore();
      doc.fillColor("#000000");
      // Bottom bar
      doc.save();
      doc.rect(0, doc.page.height - 8, doc.page.width, 8).fill(IUC_NAVY);
      doc.fontSize(7).font("Helvetica").fillColor("#888888");
      doc.text(`coursefile.ai | ${documentName}`, mx, doc.page.height - 22, { width: pw / 2 });
      doc.text(`Page ${pageNum}`, mx + pw / 2, doc.page.height - 22, { width: pw / 2, align: "right" });
      doc.restore();
      doc.fillColor("#000000");
      doc.y = 38;
    };

    addPageDecor();

    // Compact cover section — no excessive spacing
    doc.moveDown(0.5);
    doc.fontSize(11).font("Helvetica-Bold").fillColor(IUC_TEAL).text("INNOVATIVE UNIVERSITY COLLEGE", { align: "center" });
    doc.fontSize(9).font("Helvetica").fillColor(IUC_NAVY).text("MASTER OF BUSINESS ADMINISTRATION (MBA)", { align: "center" });
    doc.moveDown(0.3);
    doc.save();
    doc.moveTo(mx + pw * 0.3, doc.y).lineTo(mx + pw * 0.7, doc.y).lineWidth(2).strokeColor(IUC_GOLD).stroke();
    doc.restore();
    doc.moveDown(0.6);
    doc.fontSize(16).font("Helvetica-Bold").fillColor(IUC_NAVY).text(stripMarkdown(documentName), { align: "center" });
    doc.moveDown(0.2);
    doc.fontSize(9).font("Helvetica").fillColor("#555555").text(`Generated: ${date}`, { align: "center" });
    doc.fillColor("#000000");
    doc.moveDown(0.8);

    // Parse and render content
    const lines = content.split("\n");
    for (const line of lines) {
      if (doc.y > doc.page.height - 80) {
        doc.addPage();
        addPageDecor();
      }

      const trimmed = line.trim();

      // ## Chapter/section headings — IUC style with navy background badge
      if (trimmed.startsWith("## ")) {
        doc.moveDown(0.5);
        const headingText = stripMarkdown(trimmed.slice(3));
        const headingY = doc.y;
        doc.save();
        doc.rect(mx, headingY, pw, 24).fill(IUC_NAVY);
        doc.restore();
        doc.fontSize(12).font("Helvetica-Bold").fillColor("#FFFFFF");
        doc.text(headingText, mx + 10, headingY + 6, { width: pw - 20 });
        doc.fillColor("#000000");
        doc.x = mx;
        doc.y = headingY + 28;
        doc.moveDown(0.3);
        continue;
      }
      // ### Subsection headings — teal text with underline
      if (trimmed.startsWith("### ")) {
        doc.moveDown(0.5);
        const subText = stripMarkdown(trimmed.slice(4));
        doc.fontSize(11).font("Helvetica-Bold").fillColor(IUC_TEAL).text(subText, { width: pw });
        doc.save();
        doc.moveTo(mx, doc.y + 1).lineTo(mx + pw, doc.y + 1).lineWidth(0.5).strokeColor(IUC_TEAL).stroke();
        doc.restore();
        doc.fillColor("#000000");
        doc.moveDown(0.3);
        continue;
      }
      // # Top-level heading
      if (trimmed.startsWith("# ")) {
        doc.moveDown(0.8);
        doc.fontSize(16).font("Helvetica-Bold").fillColor(IUC_NAVY).text(stripMarkdown(trimmed.slice(2)), { width: pw });
        doc.fillColor("#000000");
        doc.moveDown(0.4);
        continue;
      }

      // Fallback: detect plain text section headers (SECTION XX, CHAPTER XX, all-caps with colon)
      if (/^(SECTION|CHAPTER|PART)\s+\d/i.test(trimmed) || (/^[A-Z][A-Z\s&,/()]{5,}:?\s*$/.test(trimmed) && trimmed.length < 80)) {
        doc.moveDown(0.5);
        const headingY = doc.y;
        doc.save();
        doc.rect(mx, headingY, pw, 24).fill(IUC_NAVY);
        doc.restore();
        doc.fontSize(11).font("Helvetica-Bold").fillColor("#FFFFFF");
        doc.text(trimmed.replace(/:$/, ""), mx + 10, headingY + 6, { width: pw - 20 });
        doc.fillColor("#000000");
        doc.x = mx;
        doc.y = headingY + 28;
        doc.moveDown(0.2);
        continue;
      }

      // Fallback: detect subsection-like labels (e.g. "Gap Analysis:", "Design Priorities:")
      if (/^[A-Z][A-Za-z\s-]+:\s*$/.test(trimmed) && trimmed.length < 50) {
        doc.moveDown(0.3);
        doc.fontSize(10).font("Helvetica-Bold").fillColor(IUC_TEAL).text(trimmed.replace(/:$/, ""), { width: pw });
        doc.save();
        doc.moveTo(mx, doc.y + 1).lineTo(mx + pw, doc.y + 1).lineWidth(0.3).strokeColor(IUC_TEAL).stroke();
        doc.restore();
        doc.fillColor("#000000");
        doc.moveDown(0.2);
        continue;
      }

      // Table separator rows — skip
      if (/^\|[-\s|:]+\|$/.test(trimmed)) continue;

      // Table rows — IUC styled. Detect both proper markdown (|...|) and loose format (text | text | text).
      const looksLikeTable = (trimmed.startsWith("|") && trimmed.endsWith("|")) ||
        (!trimmed.startsWith("-") && !trimmed.startsWith("*") && (trimmed.match(/\|/g) ?? []).length >= 2 && trimmed.length < 500);
      if (looksLikeTable) {
        // Handle both |cell|cell| and cell | cell | cell formats
        const rawCells = trimmed.startsWith("|") && trimmed.endsWith("|")
          ? trimmed.split("|").slice(1, -1)
          : trimmed.split("|");
        const cells = rawCells.map((c) => stripMarkdown(c.trim())).filter((c) => c.length > 0);
        if (cells.length < 2) { doc.fontSize(9.5).font("Helvetica").text(trimmed, { width: pw }); doc.moveDown(0.15); continue; }
        const isHeader = cells.some((c) => c.startsWith("**")) || (cells.every((c) => c === c.toUpperCase() && c.length > 1) && cells.length >= 2);
        const cleanCells = cells.map((c) => c.replace(/\*\*/g, ""));
        const numCols = cleanCells.length;
        const colWidth = pw / numCols;
        const fontSize = numCols > 5 ? 6.5 : numCols > 4 ? 7 : 8;

        if (doc.y > doc.page.height - 100) { doc.addPage(); addPageDecor(); }
        const startY = doc.y;

        doc.fontSize(fontSize).font(isHeader ? "Helvetica-Bold" : "Helvetica");
        let maxH = 14;
        for (let i = 0; i < numCols; i++) {
          const h = doc.heightOfString(cleanCells[i] ?? "", { width: colWidth - 8 });
          if (h > maxH) maxH = h;
        }
        maxH = Math.min(maxH + 6, 90);

        // Header: dark blue bg, white text. Data: alternating white/light grey.
        doc.save();
        if (isHeader) {
          doc.rect(mx, startY, pw, maxH).fill(IUC_TABLE_HEADER);
        }
        doc.restore();

        for (let i = 0; i < numCols; i++) {
          doc.fontSize(fontSize).font(isHeader ? "Helvetica-Bold" : "Helvetica");
          doc.fillColor(isHeader ? "#FFFFFF" : "#333333");
          doc.text(cleanCells[i] ?? "", mx + i * colWidth + 4, startY + 3, {
            width: colWidth - 8,
            height: maxH - 4,
            lineBreak: true,
          });
        }
        doc.fillColor("#000000");

        // Borders
        doc.save();
        doc.strokeColor("#CCCCCC").lineWidth(0.3);
        doc.moveTo(mx, startY + maxH).lineTo(mx + pw, startY + maxH).stroke();
        for (let i = 0; i <= numCols; i++) {
          doc.moveTo(mx + i * colWidth, startY).lineTo(mx + i * colWidth, startY + maxH).stroke();
        }
        doc.restore();
        doc.strokeColor("#000000");

        doc.x = mx;
        doc.y = startY + maxH;
        continue;
      }

      // Numbered list
      if (/^\d+\.\s/.test(trimmed)) {
        doc.fontSize(9.5).font("Helvetica").fillColor("#333333").text(stripMarkdown(trimmed), mx + 12, doc.y, { width: pw - 12 });
        doc.fillColor("#000000");
        doc.moveDown(0.15);
        continue;
      }

      // Bullets
      if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
        doc.fontSize(9.5).font("Helvetica").fillColor("#333333").text("\u2022  " + stripMarkdown(trimmed.slice(2)), mx + 12, doc.y, { width: pw - 12 });
        doc.fillColor("#000000");
        doc.moveDown(0.1);
        continue;
      }

      // Empty — small gap, don't waste space
      if (!trimmed) { doc.moveDown(0.15); continue; }

      // Paragraph
      doc.fontSize(9.5).font("Helvetica").fillColor("#333333").text(stripMarkdown(trimmed), { width: pw });
      doc.fillColor("#000000");
      doc.moveDown(0.15);
    }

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
