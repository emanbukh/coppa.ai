"use client";
import { ModelOptions, type ModelChoice } from "@/components/ai/model-options";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { motion } from "motion/react";
import { FileCard, type FileCardData } from "@/components/files/file-card";
import { CONVERSATION_CREATED, type ConversationCreatedDetail } from "./conversation-history";
import { PROJECT_REFRESH_EVENT, PROJECT_STATE_EVENT, type ProjectStateDetail } from "@/components/projects/project-panel";
import { AgentAvatar } from "@/components/agents/agent-avatar";
import { getAgent, isAgentId, type AgentId } from "@/lib/agents/registry";
import { cn } from "@/lib/utils";
import { Markdown } from "./markdown";
import { useHydrated } from "@/lib/use-hydrated";
import { Icon, IconButton } from "@/components/m3";

export interface UiSource {
  label: string;
  title: string;
}

export interface UiActivity {
  id: string;
  label: string;
  status: "running" | "done" | "error";
}

export interface UiMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  agentId?: AgentId;
  sources?: UiSource[];
  files?: FileCardData[];
  activities?: UiActivity[];
  /** Stream finished (export buttons only appear on complete answers). */
  complete?: boolean;
}

type StreamEvent =
  | { t: "text"; v: string }
  | { t: "notice"; v: string }
  | { t: "activity"; id: string; tool?: string; status: UiActivity["status"]; label: string }
  | { t: "file"; file: FileCardData }
  | { t: "done" };

/** Export a finished answer to a real file in the user's library (no model call). */
function ExportButtons({ message, agentId, conversationId }: { message: UiMessage; agentId: AgentId; conversationId: string | null }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [files, setFiles] = useState<FileCardData[]>([]);
  const [error, setError] = useState<string | null>(null);
  const hasTable = /^\s*\|.+\|\s*$/m.test(message.content);

  async function exportAs(format: "pdf" | "docx" | "xlsx") {
    setBusy(format);
    setError(null);
    try {
      const res = await fetch("/api/files/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format, content: message.content, agentId, conversationId: conversationId ?? undefined }),
      });
      if (!res.ok) {
        setError(await readError(res));
        return;
      }
      const { file } = (await res.json()) as { file: FileCardData };
      setFiles((prev) => [...prev, file]);
    } catch {
      setError("Export failed. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  const btn =
    "inline-flex h-6 items-center gap-1 rounded-md border border-[var(--md-sys-color-outline-variant)] px-1.5 type-label-small text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-high)] hover:text-[var(--md-sys-color-on-surface)] disabled:opacity-50 transition-colors";
  return (
    <div className="mt-2 grid gap-2 border-t border-[var(--md-sys-color-outline-variant)] pt-2">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Answer actions">
        <button
          type="button"
          className={btn}
          onClick={() => {
            void navigator.clipboard.writeText(message.content).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
        >
          <Icon name={copied ? "check" : "content_copy"} size={18} aria-hidden />
          {copied ? "Copied" : "Copy"}
        </button>
        <button type="button" className={btn} disabled={busy !== null} onClick={() => exportAs("pdf")}>
          <Icon name={busy === "pdf" ? "progress_activity" : "description"} size={18} aria-hidden className={busy === "pdf" ? "animate-spin" : ""} />
          PDF
        </button>
        <button type="button" className={btn} disabled={busy !== null} onClick={() => exportAs("docx")}>
          <Icon name={busy === "docx" ? "progress_activity" : "article"} size={18} aria-hidden className={busy === "docx" ? "animate-spin" : ""} />
          Word
        </button>
        {hasTable && (
          <button type="button" className={btn} disabled={busy !== null} onClick={() => exportAs("xlsx")}>
            <Icon name={busy === "xlsx" ? "progress_activity" : "table_chart"} size={18} aria-hidden className={busy === "xlsx" ? "animate-spin" : ""} />
            Excel
          </button>
        )}
      </div>
      {error && <p role="alert" className="type-body-small text-[var(--md-sys-color-error)]">{error}</p>}
      {files.map((f) => (
        <FileCard key={f.id} file={f} />
      ))}
    </div>
  );
}

function decodeSources(header: string | null): UiSource[] {
  if (!header) return [];
  try {
    const json = new TextDecoder().decode(Uint8Array.from(atob(header.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));
    const parsed = JSON.parse(json) as unknown;
    return Array.isArray(parsed)
      ? parsed.flatMap((s) => (s && typeof s.label === "string" && typeof s.title === "string" ? [{ label: s.label, title: s.title }] : []))
      : [];
  } catch {
    return [];
  }
}

async function readError(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    return body.error?.message ?? `Request failed (${res.status})`;
  } catch {
    return `Request failed (${res.status})`;
  }
}

/** Actions that are wired to working capabilities (more appear as their engines are built). */
const QUICK_ACTIONS = [
  { label: "Analyze my Table 4", prompt: "Analyze my Table 4 in the project thoroughly: read it, extract the academic information, evaluate the CLOs, PLO mapping, SLT, assessment and topics, tell me the weaknesses with evidence and save the facts to the project memory." },
  { label: "Improve Table 4", prompt: "Improve my Table 4: prepare a proposed improved version with an academic change summary (original, weakness, improvement, rationale, revised), keeping the original unchanged, and export it as a PDF." },
  { label: "Check consistency", prompt: "Check my project documents for consistency with each other and with the Table 4 (CLOs, PLO mapping, SLT, assessment weights, topics) and list the findings by severity." },
] as const;

/** Truncate text to a conversation title: up to `max` chars, break at word boundary, add ellipsis. */
function truncateTitle(text: string, max = 50): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > 20 ? cut.slice(0, lastSpace) : cut) + "…";
}

export function ChatPanel({
  agentId,
  conversationId: initialConversationId,
  courseId,
  initialMessages,
  models = [],
  initialModel = null,
  canConfigureAi = false,
  starters = [],
  projectId = null,
  welcome = null,
  projectHasTable4 = false,
}: {
  agentId: AgentId;
  conversationId: string | null;
  courseId?: string | null;
  /** All models available to the institution (from Settings → AI). */
  models?: ModelChoice[];
  initialModel?: string | null;
  canConfigureAi?: boolean;
  /** Suggested prompts from the agent's SKILL.md. */
  starters?: string[];
  /** JARVIS Table 4 academic project this conversation belongs to. */
  projectId?: string | null;
  /** Deterministic onboarding text shown in an empty chat while the project has no Table 4. */
  welcome?: { en: string; ms: string } | null;
  projectHasTable4?: boolean;
  initialMessages: UiMessage[];
}) {
  const agent = getAgent(agentId);
  const [messages, setMessages] = useState<UiMessage[]>(initialMessages.map((m) => ({ ...m, complete: true })));
  const [conversationId, setConversationId] = useState(initialConversationId);
  const [input, setInput] = useState("");
  const [model, setModel] = useState<string | null>(() => {
    // On first render, prefer the user's localStorage choice if it is still available.
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("coppa-chat-model");
        if (saved && models.some((m) => m.id === saved)) return saved;
      } catch { /* SSR or private browsing */ }
    }
    return initialModel ?? models[0]?.id ?? null;
  });
  const [busy, setBusy] = useState(false);
  const [hasTable4, setHasTable4] = useState(projectHasTable4);
  useEffect(() => {
    const onState = (e: Event) => {
      const d = (e as CustomEvent<ProjectStateDetail>).detail;
      if (d.projectId === projectId) setHasTable4(d.hasTable4);
    };
    window.addEventListener(PROJECT_STATE_EVENT, onState);
    return () => window.removeEventListener(PROJECT_STATE_EVENT, onState);
  }, [projectId]);
  // Persist model choice so it survives page reloads and new conversations.
  useEffect(() => {
    if (model) {
      try { localStorage.setItem("coppa-chat-model", model); } catch { /* private browsing */ }
    }
  }, [model]);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const hydrated = useHydrated();
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  async function send(event?: FormEvent, override?: string) {
    event?.preventDefault();
    const text = (override ?? input).trim();
    if (!text || busy) return;
    setError(null);
    setBusy(true);
    setInput("");
    const userMsg: UiMessage = { id: crypto.randomUUID(), role: "user", content: text };
    const replyId = crypto.randomUUID();
    setMessages((prev) => [...prev, userMsg]);

    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const res = await fetch(`/api/agents/${agentId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          conversationId: conversationId ?? undefined,
          courseId: conversationId ? undefined : (courseId ?? undefined),
          projectId: conversationId ? undefined : (projectId ?? undefined),
          model: model ?? undefined,
        }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        setError(await readError(res));
        setMessages((prev) => prev.filter((m) => m.id !== userMsg.id));
        setInput(text);
        return;
      }
      const newId = res.headers.get("X-Conversation-Id");
      if (newId && newId !== conversationId) {
        setConversationId(newId);
        window.history.replaceState(null, "", `/workspace/agents/${agentId}?c=${newId}`);
        window.dispatchEvent(
          new CustomEvent<ConversationCreatedDetail>(CONVERSATION_CREATED, { detail: { id: newId, title: truncateTitle(text), courseCode: null, agentId } }),
        );
      }
      const responder = res.headers.get("X-Agent-Id");
      const replyAgent = isAgentId(responder) ? responder : agentId;
      const sources = decodeSources(res.headers.get("X-Sources"));
      setMessages((prev) => [...prev, { id: replyId, role: "assistant", content: "", agentId: replyAgent, sources }]);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      const update = (fn: (m: UiMessage) => UiMessage) => setMessages((prev) => prev.map((m) => (m.id === replyId ? fn(m) : m)));
      const apply = (ev: StreamEvent) => {
        if (ev.t === "text") update((m) => ({ ...m, content: m.content + ev.v }));
        else if (ev.t === "notice") update((m) => ({ ...m, content: `${m.content}${m.content ? "\n\n" : ""}_${ev.v}_` }));
        else if (ev.t === "file") update((m) => ({ ...m, files: [...(m.files ?? []), ev.file] }));
        else if (ev.t === "activity") {
          if (ev.tool === "save_project_context" && ev.status === "done") window.dispatchEvent(new Event(PROJECT_REFRESH_EVENT));
          update((m) => {
            const list = m.activities ?? [];
            const next = list.some((a) => a.id === ev.id)
              ? list.map((a) => (a.id === ev.id ? { id: ev.id, label: ev.label, status: ev.status } : a))
              : [...list, { id: ev.id, label: ev.label, status: ev.status }];
            return { ...m, activities: next };
          });
        }
      };
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line) continue;
          try {
            apply(JSON.parse(line) as StreamEvent);
          } catch {
            // ignore malformed line
          }
        }
      }
      update((m) => ({ ...m, complete: true }));
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        setError("Connection lost. Please try again.");
      }
      setMessages((prev) => prev.map((m) => (m.id === replyId ? { ...m, complete: true, content: m.content || "_No answer received._" } : m)));
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Message list */}
      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6" aria-live="polite">
        {messages.length === 0 ? (
          <div className="mx-auto mt-16 max-w-md text-center">
            <div className="mb-4 flex justify-center">
              <AgentAvatar agent={agent} size="lg" />
            </div>
            <h2 className="type-title-large font-semibold">{agent.codename}</h2>
            <p className="mt-2 type-body-medium text-[var(--md-sys-color-on-surface-variant)]">{agent.summary}</p>
            {welcome && !hasTable4 && (
              <div
                className="mt-6 rounded-[16px] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container)] p-4 text-left"
                data-testid="jebat-welcome"
              >
                <p className="type-body-medium">{welcome.en}</p>
                <p className="mt-3 type-body-medium text-[var(--md-sys-color-on-surface-variant)]">{welcome.ms}</p>
                <p className="mt-3 type-body-small text-[var(--md-sys-color-on-surface-variant)]">
                  {projectId ? "Use the upload area in the Academic project panel." : "Create a project in the Academic project panel first, then upload your Table 4."}
                </p>
              </div>
            )}
            {starters.length > 0 && models.length > 0 && !(welcome && !hasTable4 && projectId) && (
              <ul className="mt-6 grid gap-2 text-left" aria-label="Suggested questions">
                {starters.map((q) => (
                  <li key={q}>
                    <button
                      type="button"
                      disabled={!hydrated || busy}
                      onClick={() => void send(undefined, q)}
                      className="w-full rounded-[12px] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container)] px-4 py-3 text-left type-body-medium hover:bg-[var(--md-sys-color-surface-container-high)] disabled:opacity-50 transition-colors"
                    >
                      {q}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <ul className="mx-auto grid max-w-3xl gap-4">
            {messages.map((m) => {
              const speaker = m.agentId ? getAgent(m.agentId) : agent;
              return (
                <motion.li
                  key={m.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18 }}
                  className={cn("flex gap-3", m.role === "user" && "justify-end")}
                >
                  {m.role === "assistant" && <AgentAvatar agent={speaker} size="sm" />}
                  <div
                    className={cn(
                      "max-w-[75%] min-w-0 px-4 py-3 type-body-large",
                      m.role === "user"
                        ? "rounded-[12px_12px_4px_12px] bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] whitespace-pre-wrap"
                        : "rounded-[4px_12px_12px_12px] bg-[var(--md-sys-color-surface-container)] text-[var(--md-sys-color-on-surface)]"
                    )}
                  >
                    {m.role === "assistant" && (
                      <p className="mb-1 type-label-medium text-[var(--md-sys-color-on-surface-variant)]">{speaker.codename}</p>
                    )}
                    {m.role === "assistant" && m.activities && m.activities.length > 0 && (
                      <ul className="mb-2 grid gap-1" aria-label="Tool activity">
                        {m.activities.map((a) => (
                          <li
                            key={a.id}
                            className={cn(
                              "flex items-center gap-1.5 type-body-small",
                              a.status === "error" ? "text-[var(--md-sys-color-error)]" : "text-[var(--md-sys-color-on-surface-variant)]"
                            )}
                          >
                            <Icon
                              name={a.status === "running" ? "progress_activity" : "build"}
                              size={18}
                              aria-hidden
                              className={a.status === "running" ? "animate-spin" : ""}
                            />
                            {a.label}
                          </li>
                        ))}
                      </ul>
                    )}
                    {!m.content && !m.files?.length ? (
                      <span className="animate-pulse text-[var(--md-sys-color-on-surface-variant)]">
                        {m.activities?.some((a) => a.status === "running") ? "Working…" : "Thinking…"}
                      </span>
                    ) : m.role === "assistant" ? (
                      <Markdown>{m.content}</Markdown>
                    ) : (
                      m.content
                    )}
                    {m.role === "assistant" && m.files && m.files.length > 0 && (
                      <div className="mt-3 grid gap-2">
                        {m.files.map((f) => (
                          <FileCard key={f.id} file={f} />
                        ))}
                      </div>
                    )}
                    {m.role === "assistant" && m.sources && m.sources.length > 0 && (
                      <p className="mt-2 border-t border-[var(--md-sys-color-outline-variant)] pt-2 type-body-small text-[var(--md-sys-color-on-surface-variant)]">
                        Sources: {m.sources.map((s) => `[${s.label}] ${s.title}`).join(" · ")}
                      </p>
                    )}
                    {m.role === "assistant" && m.complete && m.content.trim().length > 40 && (
                      <ExportButtons message={m} agentId={m.agentId ?? agentId} conversationId={conversationId} />
                    )}
                  </div>
                </motion.li>
              );
            })}
          </ul>
        )}
        <div ref={endRef} />
      </div>

      {/* Input area */}
      <form
        method="post"
        onSubmit={send}
        className="shrink-0 border-t border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] px-4 py-3 sm:px-6"
      >
        <div className="mx-auto grid max-w-3xl gap-2">
          {error && (
            <p role="alert" className="type-body-small text-[var(--md-sys-color-error)]">
              {error}
            </p>
          )}
          {projectId && hasTable4 && models.length > 0 && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick actions">
              {QUICK_ACTIONS.map((q) => (
                <button
                  key={q.label}
                  type="button"
                  disabled={busy || !hydrated}
                  onClick={() => void send(undefined, q.prompt)}
                  className="rounded-full border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container)] px-3 py-1 type-label-medium hover:bg-[var(--md-sys-color-surface-container-high)] disabled:opacity-50 transition-colors"
                >
                  {q.label}
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="chat-model" className="type-label-medium text-[var(--md-sys-color-on-surface-variant)]">
              Model
            </label>
            {models.length > 0 ? (
              <select
                id="chat-model"
                value={model ?? ""}
                onChange={(e) => setModel(e.target.value)}
                disabled={busy}
                className="h-7 max-w-full rounded-md border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container)] px-2 type-label-medium focus:outline-[var(--md-sys-color-primary)]"
              >
                <ModelOptions models={models} />
              </select>
            ) : (
              <span className="type-body-small text-[var(--md-sys-color-on-surface-variant)]">
                No models available.{" "}
                {canConfigureAi ? (
                  <a href="/workspace/settings/ai" className="text-[var(--md-sys-color-primary)] underline">
                    Add an API key in Settings → AI
                  </a>
                ) : (
                  "Ask an owner or admin to add an API key in Settings → AI."
                )}
              </span>
            )}
          </div>
          <div className="flex items-end gap-2">
            <label htmlFor="chat-input" className="sr-only">
              Message {agent.codename}
            </label>
            <textarea
              id="chat-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={`Ask ${agent.codename}…`}
              rows={2}
              maxLength={8000}
              className={cn(
                "flex-1 max-h-48 min-h-12 resize-none rounded-[12px] px-4 py-3",
                "border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)]",
                "type-body-large text-[var(--md-sys-color-on-surface)]",
                "placeholder:text-[var(--md-sys-color-on-surface-variant)]",
                "focus:outline-2 focus:outline-[var(--md-sys-color-primary)] focus:outline-offset-0",
                "transition-colors"
              )}
            />
            {busy ? (
              <IconButton
                icon="stop_circle"
                label="Stop generating"
                onClick={() => abortRef.current?.abort()}
              />
            ) : (
              <IconButton
                icon="send"
                label="Send message"
                disabled={!hydrated || !input.trim()}
                type="submit"
              />
            )}
          </div>
          <p className="type-body-small text-[var(--md-sys-color-on-surface-variant)]">
            AI drafts can be wrong. Verify requirements against your official sources.
          </p>
        </div>
      </form>
    </div>
  );
}
