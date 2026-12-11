import { z } from "zod";
import { getAgent, isAgentId, type AgentId } from "@/lib/agents/registry";
import { runAgentTurn, type EngineEvent, type TurnMeta } from "@/lib/agents/engine.server";
import { routeRequest } from "@/lib/agents/router";
import { summariseRuleset } from "@/lib/academic/ruleset";
import { loadActiveRuleset } from "@/lib/academic/active-ruleset";
import { formatCourseContext } from "@/lib/agents/course-context";
import { loadCourseContext } from "@/lib/agents/course-context.server";
import { retrieveSources } from "@/lib/knowledge/retrieve.server";
import { providerFor, ProviderUnavailableError, type ChatTurn } from "@/lib/ai";
import { loadAiConfig, modelsForRole } from "@/lib/ai/config.server";
import { chooseModel, parseModelKey } from "@/lib/ai/models";
import { loadProjectState, noProjectState } from "@/lib/projects/state.server";
import { audit } from "@/lib/audit/log";
import { getActiveMembership, getCurrentUser, mfaPending } from "@/lib/auth/dal";
import { can } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";
import { fromZod, jsonError } from "@/lib/http/errors";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { log } from "@/lib/log";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Truncate text to a conversation title: up to `max` chars, break at word boundary, add ellipsis. */
function truncateTitle(text: string, max = 50): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > 20 ? cut.slice(0, lastSpace) : cut) + "\u2026";
}

const bodySchema = z.object({
  conversationId: z.uuid().optional(),
  courseId: z.uuid().optional(),
  /** Academic project (JARVIS Table 4 workspace); must belong to the caller. */
  projectId: z.uuid().optional(),
  /** Model for this conversation (must be one of the institution's available models). */
  model: z
    .string()
    .max(170)
    .refine((v) => parseModelKey(v) !== null, "Invalid model")
    .optional(),
  message: z.string().trim().min(1).max(8000),
});

const HISTORY_LIMIT = 30;

export async function POST(request: Request, ctx: RouteContext<"/api/agents/[agentId]/chat">) {
  const { agentId: rawAgentId } = await ctx.params;
  if (!isAgentId(rawAgentId)) return jsonError(404, "unknown_agent", "Unknown agent.");
  const requestedAgent: AgentId = rawAgentId;

  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");
  if (await mfaPending()) return jsonError(401, "mfa_required", "Two-factor verification required.");
  const membership = await getActiveMembership();
  if (!membership) return jsonError(403, "no_institution", "Join or create an institution first.");
  if (!can(membership.role, "agents.use")) return jsonError(403, "forbidden", "Your role cannot use AI agents.");
  const limited = await rateLimit("chat", user.id);
  if (!limited.ok) return tooManyRequests(limited);

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fromZod(parsed.error);
  const { message } = parsed.data;

  const supabase = await createClient();
  const loaded = await loadAiConfig(supabase, membership.institutionId);
  // Members may be limited to the default model (Settings → AI); validate against what this role may use.
  const aiConfig = { ...loaded, models: modelsForRole(loaded, membership.role) };
  if (aiConfig.models.length === 0) {
    return jsonError(
      503,
      "ai_unavailable",
      aiConfig.problem ?? "AI provider is not configured. An owner or admin can add an API key in Settings → AI.",
    );
  }
  const requestedKey = parsed.data.model ? parseModelKey(parsed.data.model) : null;
  if (requestedKey && !aiConfig.models.some((m) => m.provider === requestedKey.provider && m.id === requestedKey.id)) {
    return jsonError(400, "unknown_model", "That model is not available for your institution.");
  }
  let storedModel: string | null = null;
  let projectId: string | null = null;
  if (parsed.data.projectId) {
    const { data: owned } = await supabase.from("academic_projects").select("id").eq("id", parsed.data.projectId).eq("institution_id", membership.institutionId).maybeSingle();
    if (!owned) return jsonError(404, "project_not_found", "Academic project not found.");
    projectId = owned.id;
  }

  // Resolve or create the conversation (RLS restricts to the caller's own conversations).
  let conversationId = parsed.data.conversationId;
  let courseId: string | null = null;
  if (conversationId) {
    const { data: conv } = await supabase
      .from("conversations")
      .select("id, agent_id, institution_id, course_id, model, project_id")
      .eq("id", conversationId)
      .single();
    if (!conv || conv.agent_id !== requestedAgent || conv.institution_id !== membership.institutionId) {
      return jsonError(404, "conversation_not_found", "Conversation not found.");
    }
    courseId = conv.course_id;
    storedModel = conv.model;
    // A conversation stays bound to the project it started in (the request cannot re-point it).
    projectId = conv.project_id;
  } else {
    if (parsed.data.courseId) {
      const { data: course } = await supabase
        .from("courses")
        .select("id")
        .eq("id", parsed.data.courseId)
        .eq("institution_id", membership.institutionId)
        .maybeSingle();
      if (!course) return jsonError(404, "course_not_found", "Course not found.");
      courseId = course.id;
    }
    const { data: conv, error } = await supabase
      .from("conversations")
      .insert({
        institution_id: membership.institutionId,
        user_id: user.id,
        agent_id: requestedAgent,
        course_id: courseId,
        project_id: projectId,
        model: chooseModel(aiConfig.models, parsed.data.model, aiConfig.defaultModel),
        title: truncateTitle(message),
      })
      .select("id")
      .single();
    if (error || !conv) return jsonError(500, "conversation_create_failed", "Could not start a conversation.");
    conversationId = conv.id;
  }

  // Model: explicit choice for this message → conversation's model → institution default → newest available.
  const model = chooseModel(aiConfig.models, parsed.data.model ?? storedModel, aiConfig.defaultModel);
  if (!model) return jsonError(503, "ai_unavailable", "No AI model is available for your institution.");
  if (parsed.data.conversationId && parsed.data.model && model !== storedModel) {
    await supabase.from("conversations").update({ model }).eq("id", conversationId!);
  }
  let provider;
  try {
    provider = providerFor(aiConfig, model);
  } catch (err) {
    if (err instanceof ProviderUnavailableError) return jsonError(503, "ai_unavailable", err.message);
    throw err;
  }

  const { data: history } = await supabase
    .from("messages")
    .select("role, content")
    .eq("conversation_id", conversationId)
    .in("role", ["user", "assistant"])
    .order("created_at", { ascending: false })
    .limit(HISTORY_LIMIT);

  const turns: ChatTurn[] = (history ?? [])
    .reverse()
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));
  // The API requires the conversation to start with a user turn.
  while (turns.length > 0 && turns[0]!.role !== "user") turns.shift();
  turns.push({ role: "user", content: message });

  // JARVIS delegates to a specialist when the request clearly belongs to one.
  const routing = requestedAgent === "jarvis" ? routeRequest(message) : null;
  const effectiveAgent: AgentId = routing?.agentId ?? requestedAgent;

  const { error: userMsgError } = await supabase.from("messages").insert({
    conversation_id: conversationId,
    institution_id: membership.institutionId,
    role: "user",
    content: message,
  });
  if (userMsgError) return jsonError(500, "message_save_failed", "Could not save your message.");

  const [active, course, sources] = await Promise.all([
    loadActiveRuleset(supabase, membership.institutionId),
    courseId ? loadCourseContext(supabase, membership.institutionId, courseId) : Promise.resolve(null),
    retrieveSources(supabase, membership.institutionId, message),
  ]);
  const context = {
    rulesetSummary: summariseRuleset(active.ruleset),
    institutionContext: [
      `Institution: ${membership.institutionName}. User role: ${membership.role}.`,
      course ? `COURSE CONTEXT (from coursefile.ai records):\n${formatCourseContext(course)}` : null,
      sources.block,
    ]
      .filter(Boolean)
      .join("\n"),
    delegatedBy: effectiveAgent !== requestedAgent ? requestedAgent : undefined,
  };

  const projectState = projectId ? await loadProjectState(supabase, membership.institutionId, projectId) : null;
  const state = projectState ?? noProjectState();
  context.institutionContext = [context.institutionContext, state.block].filter(Boolean).join("\n\n");
  // Skill modules are chosen from the last two user messages (follow-ups like "yes, do it" keep the same modules).
  const recentUserText = turns.filter((t) => t.role === "user").slice(-2).map((t) => t.content).join("\n");

  // Pre-seed the per-turn knowledge cache so the tool does not re-fetch the same user message.
  const knowledgeCache = new Map<string, { block: string | null; refs: { label: string; title: string }[] }>();
  knowledgeCache.set(message.toLowerCase().trim(), { block: sources.block, refs: sources.refs });

  const encoder = new TextEncoder();
  const convId = conversationId;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (ev: EngineEvent) => controller.enqueue(encoder.encode(`${JSON.stringify(ev)}\n`));
      let full = "";
      let meta: TurnMeta | null = null;
      const activities: string[] = [];
      try {
        for await (const ev of runAgentTurn({
          provider,
          agentId: effectiveAgent,
          history: turns,
          context,
          intent: { userText: recentUserText, conditions: state.conditions },
          signal: request.signal,
          toolContext: {
            supabase,
            institutionId: membership.institutionId,
            institutionName: membership.institutionName,
            userId: user.id,
            userName: user.fullName ?? user.email,
            role: membership.role,
            conversationId: convId,
            projectId,
            modelKey: model,
            knowledgeCache,
          },
        })) {
          if (ev.t === "text") full += ev.v;
          else if (ev.t === "notice") full += `${full ? "\n\n" : ""}_${ev.v}_`;
          else if (ev.t === "activity" && ev.status !== "running") activities.push(ev.label);
          else if (ev.t === "done") meta = ev.meta;
          send(ev);
        }
      } catch (err) {
        const notice = "[Generation interrupted — please try again or choose another model.]";
        full += `${full ? "\n\n" : ""}_${notice}_`;
        send({ t: "notice", v: notice });
        log.error("chat.provider_error", { err, agent: effectiveAgent, model });
      } finally {
        const files = meta?.files ?? [];
        if (full.trim() || files.length > 0) {
          await supabase.from("messages").insert({
            conversation_id: convId,
            institution_id: membership.institutionId,
            role: "assistant",
            agent_id: effectiveAgent,
            content: full.trim() || "_Generated the attached file(s)._",
            metadata: {
              model: meta?.model ?? model,
              stopReason: meta?.stopReason ?? null,
              inputTokens: meta?.inputTokens ?? 0,
              outputTokens: meta?.outputTokens ?? 0,
              toolRounds: meta?.toolRounds ?? 0,
              toolsUsed: meta?.toolsUsed ?? [],
              consulted: meta?.consulted ?? [],
              activities,
              files: files.map((f) => ({ ...f })),
              rulesetId: active.id,
              courseId,
              sources: sources.refs.map((r) => ({ ...r })),
              routedFrom: routing ? requestedAgent : null,
              routingReason: routing?.reason ?? null,
            },
          });
          await supabase.from("conversations").update({ updated_at: new Date().toISOString() }).eq("id", convId);
        }
        await audit({
          institutionId: membership.institutionId,
          actorId: user.id,
          action: "agent.chat",
          entityType: "conversation",
          entityId: convId,
          details: {
            agent: effectiveAgent,
            requestedAgent,
            model: meta?.model ?? model,
            inputTokens: meta?.inputTokens ?? 0,
            outputTokens: meta?.outputTokens ?? 0,
            toolsUsed: meta?.toolsUsed ?? [],
            consulted: meta?.consulted ?? [],
            files: files.length,
          },
        });
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Conversation-Id": convId,
      "X-Agent-Id": effectiveAgent,
      "X-Agent-Name": getAgent(effectiveAgent).codename,
      "X-Model": model,
      "X-Sources": Buffer.from(JSON.stringify(sources.refs), "utf8").toString("base64url"),
    },
  });
}
