import "server-only";
import type { ChatTurn, LlmProvider } from "@/lib/ai/types";
import { ToolsUnsupportedError } from "@/lib/ai/types";
import type { GeneratedFileCard } from "@/lib/document-generation/schema";
import { log } from "@/lib/log";
import { AGENTS, buildSystemPrompt, type AgentId } from "./registry";
import { loadModules, loadSkill, selectModules, type ModuleCondition } from "./skills/loader.server";
import { runTool, toolSpecs, type ToolContext } from "./tools/registry.server";
import type { ToolName } from "./tools/schemas";

/** Events streamed to the chat UI (NDJSON, one per line). */
export type EngineEvent =
  | { t: "text"; v: string }
  | { t: "activity"; id: string; tool: string; status: "running" | "done" | "error"; label: string }
  | { t: "file"; file: GeneratedFileCard }
  | { t: "notice"; v: string }
  | { t: "done"; meta: TurnMeta };

export interface TurnMeta {
  model: string | null;
  stopReason: string | null;
  inputTokens: number;
  outputTokens: number;
  toolRounds: number;
  toolsUsed: string[];
  consulted: AgentId[];
  files: GeneratedFileCard[];
  toolsDisabled: boolean;
}

export interface TurnOptions {
  provider: LlmProvider;
  agentId: AgentId;
  history: ChatTurn[];
  /** Context blocks shared with consulted agents (ruleset, institution, course, sources). */
  context: { rulesetSummary: string | null; institutionContext: string | null; delegatedBy?: AgentId };
  /** Recent user messages (module selection) and project facts that gate modules. */
  intent?: { userText: string; conditions: ModuleCondition[] };
  toolContext: Omit<ToolContext, "consult" | "agentId">;
  signal?: AbortSignal;
  /** Budgets (configurable; prevent runaway loops). */
  maxToolRounds?: number;
  maxConsultations?: number;
}

const DEFAULT_ROUNDS = 8;
/** Per-reply caps (security review GF-M1): tool calls per round and files per reply. */
export const MAX_CALLS_PER_ROUND = 6;
export const MAX_FILES_PER_TURN = 3;
const DEFAULT_CONSULTS = 2;
const CONSULT_MAX_TOKENS = 6000;
const CONSULT_MAX_CHARS = 12_000;

/** System prompt for an agent with its SKILL.md and the tools actually offered. */
export async function agentSystemPrompt(
  agentId: AgentId,
  context: TurnOptions["context"] & { consultedBy?: AgentId },
  tools: readonly ToolName[],
  intent?: TurnOptions["intent"],
): Promise<string> {
  const skill = await loadSkill(agentId);
  const modules = intent ? selectModules(await loadModules(agentId), intent.userText, new Set(intent.conditions)) : [];
  return buildSystemPrompt(agentId, { ...context, skillInstructions: skill?.instructions ?? null, moduleInstructions: modules.map((m) => `### Module: ${m.name}\n${m.instructions}`), tools });
}

/** Tools an agent may use: its SKILL.md list (or all) minus consult_specialist when already consulted. */
export async function toolsFor(agentId: AgentId, allowConsult: boolean): Promise<ToolName[]> {
  const skill = await loadSkill(agentId);
  const list = skill?.tools.length ? skill.tools : (["search_academic_knowledge", "get_active_ruleset", "get_course_information", "generate_document"] as ToolName[]);
  return list.filter((t) => allowConsult || t !== "consult_specialist");
}

/** A real, one-level-deep consultation of another agent (no tools, bounded output). */
async function consultAgent(opts: TurnOptions, target: AgentId, task: string): Promise<string> {
  const system = await agentSystemPrompt(target, { ...opts.context, delegatedBy: undefined, consultedBy: opts.agentId }, []);
  let text = "";
  for await (const ev of opts.provider.streamChat({ system, messages: [{ role: "user", content: task }], maxTokens: CONSULT_MAX_TOKENS, signal: opts.signal })) {
    if (ev.type === "text") text += ev.text;
    if (text.length > CONSULT_MAX_CHARS) break;
  }
  return text.trim().slice(0, CONSULT_MAX_CHARS) || `${AGENTS[target].codename} returned no answer.`;
}

/**
 * One assistant turn: stream text, run requested tools (validated, permission-checked, real backend), feed results
 * back, and repeat within the round budget. Falls back to a tool-less answer when the model rejects tools.
 */
export async function* runAgentTurn(opts: TurnOptions): AsyncGenerator<EngineEvent> {
  const maxRounds = opts.maxToolRounds ?? DEFAULT_ROUNDS;
  const maxConsults = opts.maxConsultations ?? DEFAULT_CONSULTS;
  let toolsEnabled = opts.provider.supportsTools;
  const allowed = await toolsFor(opts.agentId, true);
  const meta: TurnMeta = { model: null, stopReason: null, inputTokens: 0, outputTokens: 0, toolRounds: 0, toolsUsed: [], consulted: [], files: [], toolsDisabled: !toolsEnabled };
  let consultations = 0;
  const toolCtx: ToolContext = {
    ...opts.toolContext,
    agentId: opts.agentId,
    knowledgeCache: new Map(),
    consult: async (agent, task) => {
      if (consultations >= maxConsults) return `Consultation budget reached (${maxConsults} per reply). Continue with what you have.`;
      consultations += 1;
      meta.consulted.push(agent);
      return consultAgent(opts, agent, task);
    },
  };
  const turns: ChatTurn[] = [...opts.history];
  let producedText = false;

  for (let round = 0; round <= maxRounds; round++) {
    // The last round never offers tools, so the model must answer.
    const offer = toolsEnabled && round < maxRounds ? allowed : [];
    const system = await agentSystemPrompt(opts.agentId, opts.context, offer, opts.intent);
    let pending: Extract<import("@/lib/ai/types").ChatStreamEvent, { type: "tool_calls" }> | null = null;
    try {
      for await (const ev of opts.provider.streamChat({ system, messages: turns, tools: offer.length ? toolSpecs(offer) : undefined, signal: opts.signal })) {
        if (ev.type === "text") {
          if (ev.text) producedText = true;
          yield { t: "text", v: ev.text };
        } else if (ev.type === "refusal") {
          producedText = true;
          yield { t: "notice", v: "The AI declined to complete this request. Please rephrase or contact your administrator." };
        } else if (ev.type === "tool_calls") {
          pending = ev;
        } else {
          meta.model = ev.model;
          meta.stopReason = ev.stopReason;
          meta.inputTokens += ev.inputTokens;
          meta.outputTokens += ev.outputTokens;
        }
      }
    } catch (err) {
      if (err instanceof ToolsUnsupportedError && toolsEnabled) {
        log.warn("agent.tools_unsupported", { agent: opts.agentId });
        toolsEnabled = false;
        meta.toolsDisabled = true;
        round -= 1; // retry this round without tools
        continue;
      }
      throw err;
    }
    if (!pending) break;

    meta.toolRounds += 1;
    if (producedText) yield { t: "text", v: "\n\n" };
    turns.push(pending.assistant);
    for (const [index, call] of pending.calls.entries()) {
      const label = call.name.replace(/_/g, " ");
      yield { t: "activity", id: call.id, tool: call.name, status: "running", label: `Running ${label}…` };
      const filesSoFar = meta.toolsUsed.filter((n) => n === "generate_document").length;
      const outcome =
        index >= MAX_CALLS_PER_ROUND
          ? { content: `Skipped: at most ${MAX_CALLS_PER_ROUND} tool calls per step.`, isError: true, summary: `Skipped ${label} (too many calls)` }
          : call.name === "generate_document" && filesSoFar >= MAX_FILES_PER_TURN
            ? { content: `Skipped: at most ${MAX_FILES_PER_TURN} files per reply. Ask the user before creating more.`, isError: true, summary: "Skipped extra file (limit per reply)" }
            : allowed.includes(call.name as ToolName)
              ? await runTool(call.name, call.input, toolCtx)
              : { content: `Tool "${call.name}" is not available to ${AGENTS[opts.agentId].codename}.`, isError: true, summary: `Tool ${call.name} not available` };
      meta.toolsUsed.push(call.name);
      if (outcome.file) {
        meta.files.push(outcome.file);
        yield { t: "file", file: outcome.file };
      }
      yield { t: "activity", id: call.id, tool: call.name, status: outcome.isError ? "error" : "done", label: outcome.summary };
      turns.push({ role: "tool", toolCallId: call.id, name: call.name, content: outcome.content, isError: outcome.isError });
    }
  }

  if (!producedText && meta.files.length === 0) {
    yield {
      t: "notice",
      v: "The selected model returned no answer (some reasoning-only or preview models do this). Please choose another model from the Model menu and try again.",
    };
  }
  yield { t: "done", meta };
}
