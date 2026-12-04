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
import { generateDocxFromTemplate, convertDocxToPdf, getJsonPromptForDocType, getJsonPromptPart2, getJsonPromptPart3, parseLlmJson, flattenForTemplate } from "./docx-generator";

import { log } from "@/lib/log";

const HISTORY_LIMIT = 30;
const MAX_DOC_BYTES = 10 * 1024 * 1024;

interface HandleMessageInput {
  phone: string;
  text: string;
  pushName: string | null;
  messageId: string;
  institutionId: string;
  appUrl: string;
  document?: DocumentInfo | null;
}

export async function handleWhatsAppMessage(
  supabase: SupabaseClient<Database>,
  config: EvolutionConfig,
  input: HandleMessageInput,
): Promise<void> {
  const { phone, text, pushName, institutionId } = input;

  // 1. Verify institution.
  const { data: institution } = await supabase.from("institutions").select("id, name").eq("id", institutionId).single();
  if (!institution) { log.error("whatsapp.institution_not_found", { institutionId }); return; }

  // 2. Find or create contact.
  let contact = await findContact(supabase, institutionId, phone);
  if (!contact) {
    const { data, error } = await supabase.from("whatsapp_contacts")
      .insert({ institution_id: institutionId, phone, display_name: pushName }).select("id").single();
    if (error || !data) { log.error("whatsapp.contact_create_failed", { phone: phone.slice(-4), err: error }); return; }
    contact = { id: data.id, displayName: pushName };
  } else if (pushName && !contact.displayName) {
    await supabase.from("whatsapp_contacts").update({ display_name: pushName, updated_at: new Date().toISOString() }).eq("id", contact.id);
  }

  // 3. Find or create conversation.
  let conversationId = await findActiveConversation(supabase, contact!.id);
  if (!conversationId) {
    const { data, error } = await supabase.from("whatsapp_conversations")
      .insert({ institution_id: institutionId, contact_id: contact!.id, agent_id: "jarvis", title: text.slice(0, 80) })
      .select("id").single();
    if (error || !data) { log.error("whatsapp.conversation_create_failed", { err: error }); return; }
    conversationId = data.id;
  }

  // 4. Extract document text if attached.
  let documentText: string | null = null;
  if (input.document) {
    try {
      await sendText(config, phone, "Received your document. Analyzing...");
      const media = await downloadMedia(config, input.messageId);
      if (media && media.data.byteLength <= MAX_DOC_BYTES) {
        if (media.mimetype === "application/pdf") {
          const { extractText: extractPdf, getDocumentProxy } = await import("unpdf");
          const pdf = await getDocumentProxy(new Uint8Array(media.data));
          const { text: pages } = await extractPdf(pdf, { mergePages: false });
          documentText = (Array.isArray(pages) ? pages : [pages]).join("\n\n");
        } else if (media.mimetype.includes("wordprocessingml") || media.mimetype === "application/msword") {
          const mammoth = await import("mammoth");
          documentText = (await mammoth.extractRawText({ buffer: Buffer.from(media.data) })).value;
        }
      } else if (media && media.data.byteLength > MAX_DOC_BYTES) {
        await sendText(config, phone, "File too large (max 10 MB)."); return;
      }
    } catch (err) {
      log.error("whatsapp.document_extract_failed", { err, phone: phone.slice(-4) });
      await sendText(config, phone, "Could not read the document. Please send a valid PDF or DOCX."); return;
    }
  }

  const fullMessage = documentText ? `${text}\n\n--- UPLOADED DOCUMENT CONTENT ---\n${documentText.slice(0, 30000)}` : text;

  // 5. Store user message.
  await supabase.from("whatsapp_messages").insert({
    conversation_id: conversationId, institution_id: institutionId, role: "user", content: fullMessage,
    metadata: { phone: phone.slice(-4), messageId: input.messageId, hasDocument: !!input.document, documentName: input.document?.fileName ?? null },
  });

  // 6. Load context.
  const [active, sources] = await Promise.all([
    loadActiveRuleset(supabase, institutionId),
    retrieveSources(supabase, institutionId, text),
  ]);
  const institutionContext = [`Institution: ${institution.name}.`, `Channel: WhatsApp. User: ${pushName ?? "Unknown"} (${phone.slice(-4)}).`, sources.block].filter(Boolean).join("\n");

  // =========================================================================
  // 7. DOCUMENT UPLOAD → Generate all 7 DOCX outputs using templates
  // =========================================================================
  if (documentText && input.document) {
    try {
      await sendText(config, phone, "Document received. Generating all 7 coursefile outputs as DOCX. This may take a few minutes.");

      const docContent = documentText.slice(0, 25000);
      const appUrl = input.appUrl;
      const date = new Date().toISOString().slice(0, 10);

      const docTypes: { agentId: AgentId; label: string; template: string; docType: string }[] = [
        { agentId: "jebat", label: "1. Table 4 Review", template: "table4-review-template.docx", docType: "table4" },
        { agentId: "kasturi", label: "2. Course Outline & Lesson Plan", template: "lesson-plan-template.docx", docType: "lesson_plan" },
        { agentId: "kasturi", label: "3. Teaching Notes", template: "teaching-notes-template.docx", docType: "teaching_notes" },
        { agentId: "lekir", label: "4. JSU & CLO-PLO Analysis", template: "jsu-cloplo-template.docx", docType: "jsu" },
        { agentId: "bendahara", label: "5. Course Assessment Plan (CAP)", template: "cap-template.docx", docType: "cap" },
        { agentId: "lekiu", label: "6. Teaching Activities Proposal", template: "teaching-activities-template.docx", docType: "teaching_activities" },
        { agentId: "tuah", label: "7. CQI Report", template: "cqi-template.docx", docType: "cqi" },
      ];

      let provider;
      try { provider = getLlmProvider(); } catch (err) {
        log.error("whatsapp.provider_unavailable", { err });
        await sendText(config, phone, "AI service is not configured."); return;
      }

      const { join } = await import("node:path");
      // Templates are in the source tree; in standalone build they're in the working dir.
      const templateDir = join(process.cwd(), "src/lib/whatsapp/templates");
      const links: string[] = [];

      for (const task of docTypes) {
        try {
          await sendText(config, phone, `Generating: ${task.label}...`);
          log.info("whatsapp.agent_start", { agent: task.agentId, label: task.label });

          // Build system prompt — tell agent to output JSON only.
          const sys = buildSystemPrompt(task.agentId, {
            rulesetSummary: summariseRuleset(active.ruleset),
            institutionContext: institutionContext + "\nOutput ONLY valid JSON. No markdown, no explanation, no code blocks.",
          });

          const jsonPrompt = getJsonPromptForDocType(task.docType);
          const fullPrompt = `Based on this Table 4 document, generate structured data.\n\nDOCUMENT:\n${docContent}\n\n${jsonPrompt}`;

          let result = "";
          for await (const event of provider.streamChat({ system: sys, messages: [{ role: "user", content: fullPrompt }] })) {
            if (event.type === "text") result += event.text;
          }
          log.info("whatsapp.agent_done", { agent: task.agentId, label: task.label, len: result.length });

          // Parse JSON.
          let jsonData = parseLlmJson(result);
          if (!jsonData) {
            log.error("whatsapp.json_parse_failed", { agent: task.agentId, raw: result.slice(0, 300) });
            links.push(`${task.label}: (JSON parse failed)`); continue;
          }

          // If this doc type needs a second LLM call (e.g. lesson_plan is too large for one response)
          const part2Prompt = getJsonPromptPart2(task.docType);
          if (part2Prompt) {
            log.info("whatsapp.agent_part2_start", { agent: task.agentId, label: task.label });
            const fullPrompt2 = `Based on this Table 4 document, generate structured data.\n\nDOCUMENT:\n${docContent}\n\n${part2Prompt}`;

            let result2 = "";
            for await (const event of provider.streamChat({ system: sys, messages: [{ role: "user", content: fullPrompt2 }] })) {
              if (event.type === "text") result2 += event.text;
            }
            log.info("whatsapp.agent_part2_done", { agent: task.agentId, len: result2.length });

            const jsonData2 = parseLlmJson(result2);
            if (jsonData2) {
              jsonData = { ...jsonData, ...jsonData2 };
              log.info("whatsapp.agent_merged_part2", { agent: task.agentId, totalKeys: Object.keys(jsonData).length });
            } else {
              log.error("whatsapp.json_parse_failed_part2", { agent: task.agentId, raw: result2.slice(0, 300) });
            }

            // Part 3 (if needed — e.g. lesson_plan briefs 3-4)
            const part3Prompt = getJsonPromptPart3(task.docType);
            if (part3Prompt) {
              log.info("whatsapp.agent_part3_start", { agent: task.agentId });
              const fullPrompt3 = `Based on this Table 4 document, generate structured data.\n\nDOCUMENT:\n${docContent}\n\n${part3Prompt}`;

              let result3 = "";
              for await (const event of provider.streamChat({ system: sys, messages: [{ role: "user", content: fullPrompt3 }] })) {
                if (event.type === "text") result3 += event.text;
              }
              log.info("whatsapp.agent_part3_done", { agent: task.agentId, len: result3.length });

              const jsonData3 = parseLlmJson(result3);
              if (jsonData3) {
                jsonData = { ...jsonData, ...jsonData3 };
                log.info("whatsapp.agent_merged_part3", { agent: task.agentId, totalKeys: Object.keys(jsonData).length });
              } else {
                log.error("whatsapp.json_parse_failed_part3", { agent: task.agentId, raw: result3.slice(0, 300) });
              }
            }
          }

          // Flatten nested JSON into flat keys for template placeholders.
          const flatData = flattenForTemplate(jsonData);
          log.info("whatsapp.template_data", { agent: task.agentId, keys: Object.keys(flatData).length });

          // Fill DOCX template.
          let docxBuffer: Buffer;
          try {
            docxBuffer = await generateDocxFromTemplate(join(templateDir, task.template), flatData, task.docType);
          } catch (templateErr) {
            log.error("whatsapp.template_fill_failed", { err: templateErr, agent: task.agentId });
            links.push(`${task.label}: (template error)`); continue;
          }

          // Convert DOCX to PDF, fallback to DOCX if LibreOffice unavailable.
          const pdfBuffer = await convertDocxToPdf(docxBuffer);
          const fileId = randomUUID().replace(/-/g, "").slice(0, 16);
          const safeLabel = task.label.replace(/[^a-zA-Z0-9 ]/g, "").replace(/\s+/g, "_");
          const isPdf = pdfBuffer !== null;
          const fileName = `${safeLabel}_${date}.${isPdf ? "pdf" : "docx"}`;
          const fileData = isPdf ? pdfBuffer : docxBuffer;
          const contentType = isPdf ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

          const { error: insertErr } = await supabase.from("generated_files" as never).insert({
            id: fileId, institution_id: institutionId, file_name: fileName,
            content_type: contentType, data: fileData.toString("base64"),
          } as never);

          if (insertErr) {
            log.error("whatsapp.file_insert_failed", { err: insertErr, fileId });
            links.push(`${task.label}: (save failed)`);
          } else {
            links.push(`${task.label}:\n${appUrl}/api/files/${fileId}`);
            log.info("whatsapp.file_stored", { fileId, fileName });
          }

          await supabase.from("whatsapp_messages").insert({
            conversation_id: conversationId, institution_id: institutionId,
            role: "assistant", agent_id: task.agentId, content: JSON.stringify(jsonData).slice(0, 5000),
            metadata: { fileId, fileName, rulesetId: active.id },
          });
        } catch (err) {
          log.error("whatsapp.agent_task_failed", { err, agent: task.agentId, label: task.label });
          links.push(`${task.label}: (generation failed)`);
        }
      }

      await sendText(config, phone,
        `COURSEFILE.AI - COMPLETE OUTPUT\nDocument: ${input.document.fileName ?? "uploaded file"}\nDate: ${date}\n\n` +
        links.join("\n\n") + `\n\nAll documents generated as DOCX following IUC/MQA standards.`);

      await supabase.from("whatsapp_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);
      log.info("whatsapp.full_generation_complete", { phone: phone.slice(-4), outputs: links.length });
      return;
    } catch (err) {
      log.error("whatsapp.document_generation_crashed", { err });
      try {
        await sendText(config, phone, `Generation error: ${(err instanceof Error ? err.message : String(err)).slice(0, 200)}\n\nPlease try again.`);
      } catch { /* ignore */ }
      return;
    }
  }

  // =========================================================================
  // 8. Normal text conversation — single agent routing
  // =========================================================================
  const { data: history } = await supabase.from("whatsapp_messages")
    .select("role, content").eq("conversation_id", conversationId)
    .in("role", ["user", "assistant"]).order("created_at", { ascending: false }).limit(HISTORY_LIMIT);

  const turns: ChatTurn[] = (history ?? []).reverse().map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));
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
    if (err instanceof ProviderUnavailableError) reply = "AI service is not configured.";
    else { log.error("whatsapp.llm_error", { err, agent: effectiveAgent }); reply = "Error processing your message. Please try again."; }
  }

  const cleanReply = reply.replace(/\[GENERATE_PDF\]/g, "").trim();

  await supabase.from("whatsapp_messages").insert({
    conversation_id: conversationId, institution_id: institutionId,
    role: "assistant", agent_id: effectiveAgent, content: cleanReply,
    metadata: { rulesetId: active.id, routingReason: routing.reason },
  });
  await supabase.from("whatsapp_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);

  try { await sendText(config, phone, cleanReply); } catch (err) {
    log.error("whatsapp.send_failed", { err, phone: phone.slice(-4) }); throw err;
  }

  log.info("whatsapp.handled", { phone: phone.slice(-4), agent: effectiveAgent, routing: routing.reason, replyLength: cleanReply.length });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function findContact(supabase: SupabaseClient<Database>, institutionId: string, phone: string) {
  const { data } = await supabase.from("whatsapp_contacts").select("id, display_name")
    .eq("institution_id", institutionId).eq("phone", phone).maybeSingle();
  if (!data) return null;
  return { id: data.id, displayName: data.display_name };
}

async function findActiveConversation(supabase: SupabaseClient<Database>, contactId: string) {
  const { data } = await supabase.from("whatsapp_conversations").select("id")
    .eq("contact_id", contactId).order("updated_at", { ascending: false }).limit(1).maybeSingle();
  return data?.id ?? null;
}
