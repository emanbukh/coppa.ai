import { z } from "zod";
import { buildSystemPrompt, getAgent, isAgentId, type AgentId } from "@/lib/agents/registry";
import { routeRequest } from "@/lib/agents/router";
import { summariseRuleset } from "@/lib/academic/ruleset";
import { loadActiveRuleset } from "@/lib/academic/active-ruleset";
import { formatCourseContext } from "@/lib/agents/course-context";
import { loadCourseContext } from "@/lib/agents/course-context.server";
import { retrieveSources } from "@/lib/knowledge/retrieve.server";
import { getLlmProvider, ProviderUnavailableError, type ChatTurn } from "@/lib/ai";
import { audit } from "@/lib/audit/log";
import { getActiveMembership, getCurrentUser, mfaPending } from "@/lib/auth/dal";
import { can } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";
import { fromZod, jsonError } from "@/lib/http/errors";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { log } from "@/lib/log";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const bodySchema = z.object({
  conversationId: z.uuid().optional(),
  courseId: z.uuid().optional(),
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

  let provider;
  try {
    provider = getLlmProvider();
  } catch (err) {
    if (err instanceof ProviderUnavailableError) return jsonError(503, "ai_unavailable", err.message);
    throw err;
  }

  const supabase = await createClient();

  // Resolve or create the conversation (RLS restricts to the caller's own conversations).
  let conversationId = parsed.data.conversationId;
  let courseId: string | null = null;
  if (conversationId) {
    const { data: conv } = await supabase
      .from("conversations")
      .select("id, agent_id, institution_id, course_id")
      .eq("id", conversationId)
      .single();
    if (!conv || conv.agent_id !== requestedAgent || conv.institution_id !== membership.institutionId) {
      return jsonError(404, "conversation_not_found", "Conversation not found.");
    }
    courseId = conv.course_id;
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
        title: message.slice(0, 80),
      })
      .select("id")
      .single();
    if (error || !conv) return jsonError(500, "conversation_create_failed", "Could not start a conversation.");
    conversationId = conv.id;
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
  const system = buildSystemPrompt(effectiveAgent, {
    rulesetSummary: summariseRuleset(active.ruleset),
    institutionContext: [
      `Institution: ${membership.institutionName}. User role: ${membership.role}.`,
      course ? `COURSE CONTEXT (from coursefile.ai records):\n${formatCourseContext(course)}` : null,
      sources.block,
    ]
      .filter(Boolean)
      .join("\n"),
    delegatedBy: effectiveAgent !== requestedAgent ? requestedAgent : undefined,
  });

  const encoder = new TextEncoder();
  const convId = conversationId;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let full = "";
      let meta: Record<string, string | number | null> = {};
      try {
        for await (const event of provider.streamChat({ system, messages: turns, signal: request.signal })) {
          if (event.type === "text") {
            full += event.text;
            controller.enqueue(encoder.encode(event.text));
          } else if (event.type === "refusal") {
            const notice = "\n\n_The AI declined to complete this request. Please rephrase or contact your administrator._";
            full += notice;
            controller.enqueue(encoder.encode(notice));
          } else {
            meta = { model: event.model, stopReason: event.stopReason, inputTokens: event.inputTokens, outputTokens: event.outputTokens };
          }
        }
      } catch (err) {
        const notice = "\n\n_[Generation interrupted — please try again.]_";
        full += notice;
        controller.enqueue(encoder.encode(notice));
        log.error("chat.provider_error", { err, agent: effectiveAgent });
      } finally {
        if (full.trim()) {
          await supabase.from("messages").insert({
            conversation_id: convId,
            institution_id: membership.institutionId,
            role: "assistant",
            agent_id: effectiveAgent,
            content: full,
            metadata: { ...meta, rulesetId: active.id, courseId, sources: sources.refs.map((r) => ({ ...r })), routedFrom: routing ? requestedAgent : null, routingReason: routing?.reason ?? null },
          });
          await supabase.from("conversations").update({ updated_at: new Date().toISOString() }).eq("id", convId);
        }
        await audit({
          institutionId: membership.institutionId,
          actorId: user.id,
          action: "agent.chat",
          entityType: "conversation",
          entityId: convId,
          details: { agent: effectiveAgent, requestedAgent, ...meta },
        });
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Conversation-Id": convId,
      "X-Agent-Id": effectiveAgent,
      "X-Agent-Name": getAgent(effectiveAgent).codename,
      "X-Sources": Buffer.from(JSON.stringify(sources.refs), "utf8").toString("base64url"),
    },
  });
}
