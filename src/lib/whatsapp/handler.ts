import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { buildSystemPrompt } from "@/lib/agents/registry";
import { routeRequest } from "@/lib/agents/router";
import { summariseRuleset } from "@/lib/academic/ruleset";
import { loadActiveRuleset } from "@/lib/academic/active-ruleset";
import { retrieveSources } from "@/lib/knowledge/retrieve.server";
import { getLlmProvider, ProviderUnavailableError, type ChatTurn } from "@/lib/ai";
import { downloadMedia, sendText, sendDocument, markAsRead, type DocumentInfo, type EvolutionConfig } from "./evolution";

import { log } from "@/lib/log";

const HISTORY_LIMIT = 30;
const MAX_DOC_BYTES = 10 * 1024 * 1024;

/** Strip markdown formatting that doesn't render on WhatsApp. */
function stripMarkdownForWhatsApp(text: string): string {
  return text
    // Remove markdown tables: lines with |---|
    .replace(/^\|[-: |]+\|$/gm, "")
    // Convert table rows to simple text: | A | B | C | → A — B — C
    .replace(/^\|(.+)\|$/gm, (_match, inner: string) =>
      inner.split("|").map((c: string) => c.trim()).filter(Boolean).join(" — "))
    // Remove markdown headers: ## Title → Title
    .replace(/^#{1,6}\s+/gm, "")
    // Remove bold/italic markers: **text** → text, *text* → text
    .replace(/\*{1,3}([^*]+)\*{1,3}/g, "$1")
    // Remove code blocks
    .replace(/```[\s\S]*?```/g, (block) =>
      block.replace(/```\w*\n?/g, "").replace(/```/g, "").trim())
    // Remove inline code backticks
    .replace(/`([^`]+)`/g, "$1")
    // Convert markdown links: [text](url) → text (url)
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)")
    // Collapse multiple blank lines to max 2
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

interface HandleMessageInput {
  phone: string;
  /** Original remoteJid for replying (handles @lid format). Falls back to phone if not provided. */
  remoteJid?: string;
  text: string;
  pushName: string | null;
  messageId: string;
  institutionId: string;
  appUrl: string;
  document?: DocumentInfo | null;
  /** true for first-ever message from this phone (auto-created institution). */
  isNewUser?: boolean;
  /** The generated claim token for new users. */
  claimToken?: string | null;
}

// Track processed message IDs with timestamps to prevent duplicate processing.
// Only block duplicates within a 5-minute window — allows retries after that.
const processedMessages = new Map<string, number>();

export async function handleWhatsAppMessage(
  supabase: SupabaseClient<Database>,
  config: EvolutionConfig,
  input: HandleMessageInput,
): Promise<void> {
  const { phone, text, pushName, institutionId } = input;
  // Use remoteJid for replying — handles @lid format. Falls back to phone.
  const replyTo = input.remoteJid ?? phone;

  // 0. Dedup: skip if this exact messageId was processed in the last 5 minutes.
  const now = Date.now();
  const lastProcessed = processedMessages.get(input.messageId);
  if (lastProcessed && now - lastProcessed < 5 * 60 * 1000) {
    log.info("whatsapp.dedup_skip", { messageId: input.messageId, agoMs: now - lastProcessed });
    return;
  }
  processedMessages.set(input.messageId, now);
  // Prune entries older than 10 minutes.
  for (const [id, ts] of processedMessages) {
    if (now - ts > 10 * 60 * 1000) processedMessages.delete(id);
  }

  // 0.5. Mark message as read (human-like behavior — read before replying).
  await markAsRead(config, replyTo, input.messageId);

  // --- Upgrade / subscription flow ---
  const upgradeKeywords = /^(upgrade|subscribe|langganan|bayar)$/i;
  const planSelection = /^[12]$/;

  if (upgradeKeywords.test(text.trim())) {
    const { PLAN_PRICES } = await import("@/lib/payment/hitpay");
    const { getRedis } = await import("@/lib/queue/connection");

    const redis = getRedis();
    await redis.set(`wa:upgrade:${phone}`, "pending", "EX", 300); // 5 min TTL

    await sendText(config, replyTo,
      `📋 coursefile.ai Plans\n\n` +
      `1️⃣ Basic — RM${PLAN_PRICES.basic!.amount}/mo\n` +
      `   10 generations, Drive, WhatsApp, quality retries\n\n` +
      `2️⃣ Pro — RM${PLAN_PRICES.pro!.amount}/mo\n` +
      `   Unlimited generations, max references & retries\n\n` +
      `Reply 1 or 2 to upgrade.`
    );
    return;
  }

  if (planSelection.test(text.trim())) {
    const { getRedis } = await import("@/lib/queue/connection");
    const redis = getRedis();
    const pending = await redis.get(`wa:upgrade:${phone}`);

    if (pending) {
      await redis.del(`wa:upgrade:${phone}`);

      const { PLAN_PRICES, createPaymentRequest } = await import("@/lib/payment/hitpay");
      const { buildReference } = await import("@/lib/payment/payments");

      const tier = text.trim() === "1" ? "basic" : "pro";
      const plan = PLAN_PRICES[tier]!;
      const ref = buildReference(institutionId, tier, "whatsapp");

      try {
        const result = await createPaymentRequest({
          amount: plan.amount,
          currency: "MYR",
          email: "",
          name: pushName ?? "WhatsApp User",
          purpose: `coursefile.ai ${plan.label}`,
          referenceNumber: ref,
          redirectUrl: input.appUrl + "/workspace/settings/subscription?payment=complete",
        });

        await sendText(config, replyTo,
          `Here's your payment link for ${plan.label} (RM${plan.amount}):\n\n` +
          `${result.url}\n\n` +
          `Link expires in 24 hours.`
        );
      } catch (err) {
        log.error("whatsapp.payment_link_failed", { err, phone, tier });
        await sendText(config, replyTo, "Sorry, couldn't generate payment link. Please try again later.");
      }
      return;
    }
    // If no pending state, fall through to normal message handling
  }

  // 1. Verify institution.
  const { data: institution } = await supabase.from("institutions").select("id, name").eq("id", institutionId).single();
  if (!institution) { log.error("whatsapp.institution_not_found", { institutionId }); return; }

  // 2. Find or create contact.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  let contact = await findContact(supabase, institutionId, phone);
  if (!contact) {
    const { data, error } = await db.from("whatsapp_contacts")
      .insert({ institution_id: institutionId, phone, display_name: pushName }).select("id").single();
    if (error || !data) { log.error("whatsapp.contact_create_failed", { phone: phone.slice(-4), err: error }); return; }
    contact = { id: (data as { id: string }).id, displayName: pushName };
  } else if (pushName && !contact.displayName) {
    await db.from("whatsapp_contacts").update({ display_name: pushName, updated_at: new Date().toISOString() }).eq("id", contact.id);
  }

  // =========================================================================
  // 2.5. New user welcome — send once, then return
  // =========================================================================
  if (input.isNewUser) {
    const welcomeMsg =
      `Hi ${pushName ?? "there"}! I'm JARVIS from coursefile.ai. ` +
      `I help lecturers generate 7 MQA-quality coursefiles from your Table 4.\n\n` +
      `You get 2 free generations to try it out.\n\n` +
      `Before we start, what is your institution name?`;
    await sendText(config, replyTo, welcomeMsg);

    // Store welcome in a new conversation so the onboarding flow can continue.
    const { data: conv } = await db.from("whatsapp_conversations")
      .insert({ institution_id: institutionId, contact_id: contact!.id, agent_id: "jarvis", title: "Onboarding" })
      .select("id").single();
    if (conv) {
      await db.from("whatsapp_messages").insert({
        conversation_id: (conv as { id: string }).id, institution_id: institutionId,
        role: "user", content: text,
        metadata: { phone: phone.slice(-4), messageId: input.messageId },
      });
      await db.from("whatsapp_messages").insert({
        conversation_id: (conv as { id: string }).id, institution_id: institutionId,
        role: "assistant", agent_id: "jarvis", content: welcomeMsg,
      });
    }
    return;
  }

  // =========================================================================
  // 2.6. Onboarding check — route to onboarding if not complete
  // =========================================================================
  const { getTenantConfig } = await import("@/lib/tenant/config");
  const tenantConfig = await getTenantConfig(supabase, institutionId);

  if (tenantConfig && !tenantConfig.onboardingComplete) {
    // If a document arrives mid-onboarding, process it normally below, then remind.
    if (!input.document) {
      // Find or create conversation for onboarding messages.
      let onboardingConvId = await findActiveConversation(supabase, contact!.id);
      if (!onboardingConvId) {
        const { data: conv } = await db.from("whatsapp_conversations")
          .insert({ institution_id: institutionId, contact_id: contact!.id, agent_id: "jarvis", title: "Onboarding" })
          .select("id").single();
        onboardingConvId = conv ? (conv as { id: string }).id : null;
      }

      if (onboardingConvId) {
        // Store user message.
        await db.from("whatsapp_messages").insert({
          conversation_id: onboardingConvId, institution_id: institutionId,
          role: "user", content: text,
          metadata: { phone: phone.slice(-4), messageId: input.messageId },
        });

        const result = await handleOnboarding(supabase, config, input, institutionId, institution, onboardingConvId, replyTo);
        if (result === "in_progress") return;
        // "done" → fall through to normal flow for this message.
      }
    }
    // Document during onboarding: fall through to pipeline, then remind at step 7.
  }

  // 3. Find or create conversation.
  let conversationId = await findActiveConversation(supabase, contact!.id);
  const conversationIsNew = !conversationId;
  if (!conversationId) {
    const { data, error } = await db.from("whatsapp_conversations")
      .insert({ institution_id: institutionId, contact_id: contact!.id, agent_id: "jarvis", title: text.slice(0, 80) })
      .select("id").single();
    if (error || !data) { log.error("whatsapp.conversation_create_failed", { err: error }); return; }
    conversationId = (data as { id: string }).id;
  }

  // =========================================================================
  // 3.5. Returning user greeting — new conversation for a known user
  // =========================================================================
  if (!input.isNewUser && conversationIsNew && !input.document) {
    const greeting = `Hi ${contact!.displayName ?? pushName ?? "there"}, ${institution.name}. How can I help you?`;
    await sendText(config, replyTo, greeting);
  }

  // 4. Extract document text if attached.
  let documentText: string | null = null;
  if (input.document) {
    try {
      await sendText(config, replyTo, "Received your document. Analyzing...");

      // Try base64 from webhook payload first (webhookBase64=true), then fallback to downloadMedia.
      let mediaData: Uint8Array | null = null;
      let mediaMimetype = input.document.mimetype;

      if (input.document.base64) {
        log.info("whatsapp.media_from_webhook_base64", { bytes: input.document.base64.length });
        // Strip data URI prefix if present (e.g., "data:application/pdf;base64,...")
        const raw = input.document.base64.includes(",") ? input.document.base64.split(",")[1]! : input.document.base64;
        mediaData = Uint8Array.from(Buffer.from(raw, "base64"));
      } else {
        log.info("whatsapp.media_fallback_download", { messageId: input.messageId.slice(0, 15) });
        const media = await downloadMedia(config, input.messageId, input.remoteJid);
        if (media) {
          mediaData = media.data;
          mediaMimetype = media.mimetype;
        }
      }

      if (!mediaData) {
        await sendText(config, replyTo, "Could not download the document from WhatsApp. Please try sending it again.");
        return;
      }
      if (mediaData.byteLength > MAX_DOC_BYTES) {
        await sendText(config, replyTo, "File too large (max 10 MB)."); return;
      }

      if (mediaMimetype === "application/pdf") {
        const { extractText: extractPdf, getDocumentProxy } = await import("unpdf");
        const pdf = await getDocumentProxy(new Uint8Array(mediaData));
        const { text: pages } = await extractPdf(pdf, { mergePages: false });
        documentText = (Array.isArray(pages) ? pages : [pages]).join("\n\n");
      } else if (mediaMimetype.includes("wordprocessingml") || mediaMimetype === "application/msword") {
        const mammoth = await import("mammoth");
        documentText = (await mammoth.extractRawText({ buffer: Buffer.from(mediaData) })).value;
      } else if (mediaMimetype.includes("spreadsheetml") || mediaMimetype.includes("ms-excel")) {
        const { extractXlsxText } = await import("./xlsx-extract");
        documentText = await extractXlsxText(new Uint8Array(mediaData));
      }
    } catch (err) {
      log.error("whatsapp.document_extract_failed", { err, phone: phone.slice(-4) });
      await sendText(config, replyTo, "Could not read the document. Please send a valid PDF, DOCX, or XLSX."); return;
    }
  }

  const fullMessage = documentText ? `${text}\n\n--- UPLOADED DOCUMENT CONTENT ---\n${documentText.slice(0, 30000)}` : text;

  // 5. Store user message.
  await db.from("whatsapp_messages").insert({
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
  // 7. DOCUMENT UPLOAD → Tenant-aware pipeline with tier limits and progress
  // =========================================================================
  if (documentText && input.document) {
    let reservation: { transactionId: string; source: "monthly" | "purchased" } | null = null;
    try {
      // 1. Get tenant config
      const { getTenantConfig: getTc, createTenantConfig } = await import("@/lib/tenant/config");

      if (!institutionId) {
        await sendText(config, replyTo,
          "To generate coursefiles, you need an account first.\n\n" +
          `Sign up for a free trial (2 free generations) here:\n${input.appUrl}/signup\n\n` +
          "Once registered, send your Table 4 again and I'll process it for you.");
        return;
      }

      let tc = tenantConfig ?? await getTc(supabase, institutionId);
      if (!tc) {
        tc = await createTenantConfig(supabase, institutionId);
      }
      // Defensive: ensure institutionId is never null/undefined on the config object.
      if (!tc.institutionId) {
        log.warn("whatsapp.tc_missing_institution_id", { tcKeys: Object.keys(tc), institutionId });
        tc = { ...tc, institutionId };
      }

      // 2. Check credits
      const { getCreditBalance, totalCredits: totalCred, reserveCredit } = await import("@/lib/credits/balance");
      const balance = await getCreditBalance(supabase, institutionId);
      if (totalCred(balance) < 1) {
        await sendText(config, replyTo,
          `No credits remaining.\n\n` +
          `Buy credits: ${input.appUrl}/workspace/settings/subscription\n` +
          `Or reply "buy credits" for a payment link.`);
        return;
      }

      // Reserve 1 credit
      reservation = await reserveCredit(supabase, institutionId, "pending");
      if (!reservation) {
        await sendText(config, replyTo, "No credits remaining. Buy credits or upgrade your plan.");
        return;
      }

      // 3. Run pipeline — only send one "generating" message, suppress all progress
      await sendText(config, replyTo,
        `Generating 7 coursefiles for your Table 4. This takes about 20-30 minutes. I'll send you the documents when ready.`);

      const { runPipeline } = await import("@/lib/coursefile/pipeline");
      const result = await runPipeline({
        documentText: documentText.slice(0, 25000),
        tenantConfig: tc,
        userId: contact!.id,
        channel: "whatsapp",
        supabase,
        // Suppress all progress messages — we only send start + final output
        onProgress: async () => {},
        creditReservation: {
          transactionId: reservation.transactionId,
          source: reservation.source,
          institutionId,
        },
      });

      // 4. Build download links from Supabase Storage (signed URLs, 7 days)
      const DOC_LABELS: Record<string, string> = {
        table4: "Table 4 (Improvement)",
        textbook: "Textbook / E-Book",
        lesson_plan: "Lesson Plan & Course Outline",
        jsu: "JSU, CLO-PLO Analysis",
        cap: "Course Assessment Plan",
        teaching_activities: "Teaching Activities",
        cqi: "CQI Report",
      };

      const courseCode = result.courseContext.course.code;
      const docLines: string[] = [];
      let docNum = 1;

      for (const r of result.results) {
        if (r.score === 0) continue; // skip failed generations
        const storagePath = `coursefiles/${result.eventId}/${courseCode}_${r.docType}.docx`;
        const { data: signedData } = await supabase.storage
          .from("generated-files")
          .createSignedUrl(storagePath, 7 * 24 * 60 * 60); // 7 days
        const label = DOC_LABELS[r.docType] ?? r.docType;
        if (signedData?.signedUrl) {
          docLines.push(`${docNum}. ${label}:\n${signedData.signedUrl}`);
        } else {
          docLines.push(`${docNum}. ${label}: (file not available)`);
        }
        docNum++;
      }

      const today = new Date().toISOString().split("T")[0];
      await sendText(config, replyTo,
        `COURSEFILE.AI \u2014 COMPLETE OUTPUT\n` +
        `Document: ${input.document.fileName ?? "Table 4"}\n` +
        `Date: ${today}\n\n` +
        docLines.join("\n\n") +
        `\n\nAll documents generated as DOCX following MQA COPPA standards.\n\n` +
        `To manage your documents, sign in at:\n${input.appUrl}/login`);

      // 4b. Send PDF files via WhatsApp (previewable on mobile)
      try {
        const { convertDocxToPdf } = await import("@/lib/whatsapp/docx-generator");
        for (const r of result.results) {
          if (r.score === 0) continue;
          const storagePath = `coursefiles/${result.eventId}/${courseCode}_${r.docType}.docx`;
          const { data: fileData, error: dlErr } = await supabase.storage.from("generated-files").download(storagePath);
          if (dlErr || !fileData) continue;
          const docxBuffer = Buffer.from(await fileData.arrayBuffer());
          let pdfBase64: string;
          try {
            const pdfBuffer = await convertDocxToPdf(docxBuffer);
            if (!pdfBuffer) throw new Error("PDF conversion returned null");
            pdfBase64 = pdfBuffer.toString("base64");
          } catch {
            // Fallback to DOCX if PDF conversion fails
            pdfBase64 = docxBuffer.toString("base64");
            const label = DOC_LABELS[r.docType] ?? r.docType;
            await sendDocument(config, replyTo, pdfBase64, `${courseCode}_${r.docType}.docx`, label);
            continue;
          }
          const label = DOC_LABELS[r.docType] ?? r.docType;
          await sendDocument(config, replyTo, pdfBase64, `${courseCode}_${r.docType}.pdf`, label);
        }
      } catch (err) {
        log.warn("whatsapp.doc_send_failed", { err: err instanceof Error ? err.message : String(err) });
      }

      // 5. Store messages
      await db.from("whatsapp_messages").insert({
        conversation_id: conversationId, institution_id: institutionId,
        role: "assistant", agent_id: "jarvis",
        content: `Generated ${result.results.length} documents (avg ${result.avgScore}/100)`,
        metadata: { eventId: result.eventId, avgScore: result.avgScore },
      });

      await db.from("whatsapp_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);

      // 6. If onboarding is not complete, remind about pending setup.
      if (tenantConfig && !tenantConfig.onboardingComplete) {
        await sendText(config, replyTo,
          "By the way, what is your institution name? I need it to organise your files."
        );
      }

      return;

    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      log.error("whatsapp.pipeline_failed", { err: errMsg, institutionId, stack: err instanceof Error ? err.stack?.slice(0, 500) : undefined });

      // Release credit on pipeline error
      if (reservation) {
        try {
          const { releaseCredit: relCredit } = await import("@/lib/credits/balance");
          await relCredit(supabase, institutionId, "pending", reservation.source);
        } catch { /* ignore release errors */ }
      }

      try {
        await sendText(config, replyTo,
          "Sorry, something went wrong while generating your coursefiles. Please try uploading your document again.");
      } catch { /* ignore */ }
      return;
    }
  }

  // =========================================================================
  // 7.5. Credit purchase keyword check
  // =========================================================================
  const creditKeywords = /^(buy\s*credits?|beli\s*kredit|topup|top.up|credit\s*generation|kredit\s*penjanaan|baki\s*kredit|credit\s*balance|my\s*credits?|berapa\s*kredit)/i;
  if (creditKeywords.test(text)) {
    const { getCreditBalance, totalCredits: totalCred2 } = await import("@/lib/credits/balance");
    const { listPacks } = await import("@/lib/credits/packs");
    const balance = await getCreditBalance(supabase, institutionId);
    const total = totalCred2(balance);
    const packs = await listPacks(supabase);
    const packList = packs
      .map((p, i) => `${i + 1}. ${p.credits} credits \u2014 RM ${p.priceMyr.toFixed(2)}`)
      .join("\n");

    const balanceInfo = total > 0
      ? `Your balance: ${total} credit${total === 1 ? "" : "s"} remaining` +
        (balance.monthly_credits > 0 ? ` (${balance.monthly_credits} monthly + ${balance.purchased_credits} purchased)` : "") +
        `\n\n`
      : `Your balance: 0 credits\n\n`;

    await sendText(config, replyTo,
      balanceInfo +
      `Credit Packs:\n\n${packList}\n\n` +
      `1 credit = 1 coursefile generation (7 documents)\nCredits never expire.\n\n` +
      `To buy: ${input.appUrl}/workspace/settings/subscription`);

    await db.from("whatsapp_messages").insert({
      conversation_id: conversationId, institution_id: institutionId,
      role: "user", content: text,
    });
    await db.from("whatsapp_messages").insert({
      conversation_id: conversationId, institution_id: institutionId,
      role: "assistant", agent_id: "jarvis", content: `Credit packs listing sent`,
    });
    return;
  }

  // =========================================================================
  // 8. Normal text conversation — single agent routing
  // =========================================================================
  const { data: history } = await db.from("whatsapp_messages")
    .select("role, content").eq("conversation_id", conversationId)
    .in("role", ["user", "assistant"]).order("created_at", { ascending: false }).limit(HISTORY_LIMIT);

  const turns: ChatTurn[] = ((history ?? []) as { role: string; content: string }[]).reverse().map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));
  while (turns.length > 0 && turns[0]!.role !== "user") turns.shift();

  const routing = routeRequest(text);
  const effectiveAgent = routing.agentId;

  const system = buildSystemPrompt(effectiveAgent, {
    rulesetSummary: summariseRuleset(active.ruleset),
    institutionContext: institutionContext +
      "\n\n=== WHATSAPP CHANNEL CONTEXT (OVERRIDES EVERYTHING ABOVE) ===" +
      "\nYou are responding on WhatsApp, NOT the web platform. IGNORE any instructions from your skill that say you cannot process files or that tools are not connected. On WhatsApp, file processing works differently." +
      "\n\nWHAT THE USER SHOULD DO:" +
      "\n- To generate coursefiles: SEND the Table 4 file (PDF, Word, or Excel) directly in this WhatsApp chat." +
      "\n- The system will AUTOMATICALLY extract the data, generate 7 coursefiles, and send them back as PDFs." +
      "\n- This uses 1 credit. Tell the user to just send the file — nothing else needed." +
      "\n- NEVER tell users to go to the website to upload files. NEVER say you cannot process files. The WhatsApp pipeline handles it." +
      "\n\nWHAT YOU CAN DO:" +
      "\n- Answer academic questions about CLOs, PLOs, SLT, assessment, OBE, MQA, COPPA" +
      "\n- Check courses, validate outcomes, calculate SLT" +
      "\n- Check the user's credit balance" +
      "\n\nWHAT YOU CANNOT DO:" +
      "\n- You cannot read the content of uploaded files yourself — the pipeline does that" +
      "\n- You cannot generate PDF/DOCX files in chat — the pipeline does that when a Table 4 is uploaded" +
      "\n- Do NOT offer to 'draft content in text' or 'write in markdown'. Just tell them to send the Table 4." +
      "\n\nFORMATTING RULES (strict):" +
      "\n- Do NOT use markdown tables, headers (#), or bold (**). They render as raw text on WhatsApp." +
      "\n- Use short paragraphs separated by blank lines." +
      "\n- Use simple numbered lists (1. 2. 3.) or bullet points (•) sparingly." +
      "\n- Use emoji for visual emphasis instead of formatting." +
      "\n- Keep replies under 500 words — this is a mobile chat." +
      "\n- Be conversational and direct, like a knowledgeable colleague texting.",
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

  const cleanReply = stripMarkdownForWhatsApp(reply.replace(/\[GENERATE_PDF\]/g, "").trim());

  await db.from("whatsapp_messages").insert({
    conversation_id: conversationId, institution_id: institutionId,
    role: "assistant", agent_id: effectiveAgent, content: cleanReply,
    metadata: { rulesetId: active.id, routingReason: routing.reason },
  });
  await db.from("whatsapp_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);

  try { await sendText(config, replyTo, cleanReply); } catch (err) {
    log.error("whatsapp.send_failed", { err, phone: phone.slice(-4) }); throw err;
  }

  log.info("whatsapp.handled", { phone: phone.slice(-4), agent: effectiveAgent, routing: routing.reason, replyLength: cleanReply.length });
}

// ---------------------------------------------------------------------------
// Onboarding state machine
// ---------------------------------------------------------------------------

/**
 * Handle the conversational onboarding flow for WhatsApp-created institutions.
 * Checks what data is still missing and collects it step-by-step.
 * Returns "done" when onboarding is complete, "in_progress" when waiting for more input.
 */
async function handleOnboarding(
  supabase: SupabaseClient<Database>,
  config: EvolutionConfig,
  input: HandleMessageInput,
  institutionId: string,
  institution: { id: string; name: string },
  conversationId: string,
  replyTo: string,
): Promise<"done" | "in_progress"> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const { text } = input;

  // Step 1: Check if institution name still needs collecting.
  if (institution.name.endsWith("'s Institution")) {
    // User's reply IS the institution name — use it directly.
    const newName = text.trim();
    if (newName.length < 2) {
      await sendReplyAndStore(db, config, replyTo, conversationId, institutionId,
        "Could you give me a name that's at least 2 characters?");
      return "in_progress";
    }

    await db.from("institutions")
      .update({ name: newName.slice(0, 200), updated_at: new Date().toISOString() })
      .eq("id", institutionId);

    await sendReplyAndStore(db, config, replyTo, conversationId, institutionId,
      `Got it, ${newName}!\n\nWhat programme are you teaching in? (e.g. "MBA" or "Diploma in IT")`);
    return "in_progress";
  }

  // Step 2: Check if a programme exists.
  const { count: progCount } = await db
    .from("programmes")
    .select("id", { count: "exact", head: true })
    .eq("institution_id", institutionId);

  if (!progCount || progCount === 0) {
    // Parse programme from user's text: first word = code if multi-word, else whole = both.
    const { code, name } = parseCodeAndName(text);

    await db.from("programmes").insert({
      institution_id: institutionId,
      code: code.slice(0, 50),
      name: name.slice(0, 200),
    });

    await sendReplyAndStore(db, config, replyTo, conversationId, institutionId,
      `Programme "${code} - ${name}" added.\n\nNow, what course would you like to generate coursefiles for? (e.g. "MBA1123 Accounting and Finance")`);
    return "in_progress";
  }

  // Step 3: Check if a course exists.
  const { count: courseCount } = await db
    .from("courses")
    .select("id", { count: "exact", head: true })
    .eq("institution_id", institutionId);

  if (!courseCount || courseCount === 0) {
    const { code, name } = parseCodeAndName(text);

    // Get the first programme for linking.
    const { data: prog } = await db
      .from("programmes")
      .select("id")
      .eq("institution_id", institutionId)
      .limit(1)
      .single();

    await db.from("courses").insert({
      institution_id: institutionId,
      programme_id: prog ? (prog as { id: string }).id : null,
      code: code.slice(0, 50),
      name: name.slice(0, 200),
    });

    // All data collected — mark onboarding complete.
    const { updateTenantConfig } = await import("@/lib/tenant/config");
    await updateTenantConfig(supabase, institutionId, { onboardingComplete: true });

    // Fetch updated institution name.
    const { data: updatedInst } = await db.from("institutions").select("name").eq("id", institutionId).single();
    const instName = updatedInst ? (updatedInst as { name: string }).name : institution.name;

    const claimUrl = input.claimToken
      ? `${input.appUrl}/claim/${input.claimToken}`
      : `${input.appUrl}/signup`;

    await sendReplyAndStore(db, config, replyTo, conversationId, institutionId,
      `All set! Here's your workspace:\n` +
      `Institution: ${instName}\n` +
      `Programme: ${code} - ${name}\n` +
      `2 free generations available.\n\n` +
      `Send me a Table 4 (PDF, Word, or Excel) to generate your coursefiles.\n\n` +
      `Access your workspace online:\n${claimUrl}`);

    log.info("whatsapp.onboarding_complete", { institutionId, phone: input.phone.slice(-4) });
    return "done";
  }

  // All steps already filled (shouldn't normally reach here).
  const { updateTenantConfig } = await import("@/lib/tenant/config");
  await updateTenantConfig(supabase, institutionId, { onboardingComplete: true });
  return "done";
}

/**
 * Parse a user message into code + name.
 * If message contains a space, first word = code, rest = name.
 * Otherwise code = message, name = message.
 */
function parseCodeAndName(text: string): { code: string; name: string } {
  const trimmed = text.trim();
  const spaceIdx = trimmed.indexOf(" ");
  if (spaceIdx > 0) {
    return {
      code: trimmed.slice(0, spaceIdx),
      name: trimmed.slice(spaceIdx + 1).trim(),
    };
  }
  return { code: trimmed, name: trimmed };
}

/** Send a text reply and store it as an assistant message in the conversation. */
async function sendReplyAndStore(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  config: EvolutionConfig,
  replyTo: string,
  conversationId: string,
  institutionId: string,
  message: string,
): Promise<void> {
  await sendText(config, replyTo, message);
  await db.from("whatsapp_messages").insert({
    conversation_id: conversationId,
    institution_id: institutionId,
    role: "assistant",
    agent_id: "jarvis",
    content: message,
  });
  await db.from("whatsapp_conversations")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", conversationId);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function findContact(supabase: SupabaseClient<Database>, institutionId: string, phone: string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const { data } = await db.from("whatsapp_contacts").select("id, display_name")
    .eq("institution_id", institutionId).eq("phone", phone).maybeSingle();
  if (!data) return null;
  const row = data as { id: string; display_name: string | null };
  return { id: row.id, displayName: row.display_name };
}

async function findActiveConversation(supabase: SupabaseClient<Database>, contactId: string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const { data } = await db.from("whatsapp_conversations").select("id")
    .eq("contact_id", contactId).order("updated_at", { ascending: false }).limit(1).maybeSingle();
  return (data as { id: string } | null)?.id ?? null;
}
