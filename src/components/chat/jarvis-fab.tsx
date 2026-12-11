"use client";
import { useEffect, useRef, useState, useCallback, type KeyboardEvent as ReactKeyboardEvent } from "react";
import Link from "next/link";
import { Fab, Icon, IconButton } from "@/components/m3";
import { cn } from "@/lib/utils";
import { useFocusTrap } from "@/lib/use-focus-trap";

/** Timeout in ms before a "Thinking..." state is treated as a failure. */
const BUSY_TIMEOUT_MS = 30_000;

/** Patterns that indicate a failed/error assistant message. */
function isErrorMessage(content: string): boolean {
  return (
    /generation interrupted/i.test(content) ||
    /response timed out/i.test(content) ||
    /no answer received/i.test(content)
  );
}

interface CompactMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  /** true when the stream has finished (success or error). */
  complete?: boolean;
  /** true when this message represents an error state. */
  isError?: boolean;
}

export function JarvisFab() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<CompactMessage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const lastUserTextRef = useRef<string>("");
  useFocusTrap(panelRef, open);

  // Hide FAB when any dialog/modal is open in the DOM
  useEffect(() => {
    const check = () => setModalOpen(!!document.querySelector("[role='dialog']:not([data-jarvis])"));
    check();
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  const endRef = useRef<HTMLDivElement>(null);

  // Busy timeout: if busy for more than BUSY_TIMEOUT_MS, force-stop and show error
  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => {
      setBusy(false);
      setMessages((prev) => {
        // Find the last assistant message that has no content (still "Thinking...")
        const last = [...prev].reverse().find((m) => m.role === "assistant" && !m.content);
        if (last) {
          return prev.map((m) =>
            m.id === last.id
              ? { ...m, content: "Response timed out. Try again or switch to a different model.", complete: true, isError: true }
              : m
          );
        }
        // If there's a last assistant message with content, just mark it complete
        const lastAssistant = [...prev].reverse().find((m) => m.role === "assistant");
        if (lastAssistant && !lastAssistant.complete) {
          return prev.map((m) =>
            m.id === lastAssistant.id ? { ...m, complete: true } : m
          );
        }
        return prev;
      });
    }, BUSY_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [busy]);

  // Escape to close + scroll lock
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", handler);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", handler);
      document.body.style.overflow = "";
    };
  }, [open]);

  // Focus input when panel opens
  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  // Scroll to bottom on new message
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  const sendMessage = useCallback(async (text: string) => {
    if (!text || busy) return;
    setError(null);
    setBusy(true);
    setInput("");
    lastUserTextRef.current = text;
    const userMsg: CompactMessage = { id: crypto.randomUUID(), role: "user", content: text };
    const replyId = crypto.randomUUID();
    setMessages((prev) => [...prev, userMsg]);

    try {
      const res = await fetch("/api/agents/jarvis/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text }),
      });
      if (!res.ok || !res.body) {
        setError("Failed to reach JARVIS. Try the full chat.");
        setMessages((prev) => prev.filter((m) => m.id !== userMsg.id));
        setInput(text);
        return;
      }

      setMessages((prev) => [...prev, { id: replyId, role: "assistant", content: "" }]);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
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
            const ev = JSON.parse(line) as { t: string; v?: string };
            if (ev.t === "text" && ev.v) {
              setMessages((prev) =>
                prev.map((m) => (m.id === replyId ? { ...m, content: m.content + ev.v } : m))
              );
            } else if (ev.t === "notice" && ev.v) {
              // Display notices (including "Generation interrupted") as visible content
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === replyId
                    ? {
                        ...m,
                        content: `${m.content}${m.content ? "\n\n" : ""}${ev.v}`,
                        isError: isErrorMessage(ev.v ?? ""),
                      }
                    : m
                )
              );
            }
          } catch {
            // ignore malformed
          }
        }
      }
      // Mark the reply as complete; detect error content
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== replyId) return m;
          const hasError = m.isError || isErrorMessage(m.content);
          return { ...m, complete: true, isError: hasError || undefined };
        })
      );
    } catch {
      setError("Connection lost.");
      setMessages((prev) =>
        prev.map((m) =>
          m.id === replyId
            ? { ...m, content: m.content || "No answer received.", complete: true, isError: true }
            : m
        )
      );
    } finally {
      setBusy(false);
    }
  }, [busy]);

  async function send() {
    const text = input.trim();
    await sendMessage(text);
  }

  function retry() {
    const text = lastUserTextRef.current;
    if (!text) return;
    // Remove the last failed assistant message before retrying
    setMessages((prev) => {
      const lastAssistantIdx = [...prev].reverse().findIndex((m) => m.role === "assistant");
      if (lastAssistantIdx < 0) return prev;
      const idx = prev.length - 1 - lastAssistantIdx;
      const msg = prev[idx];
      if (msg?.isError) {
        // Also remove the user message right before it
        const userIdx = idx - 1;
        return prev.filter((_, i) => i !== idx && i !== userIdx);
      }
      return prev;
    });
    void sendMessage(text);
  }

  function onKeyDown(e: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  }

  return (
    <>
      {/* Scrim */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/32"
          onClick={() => setOpen(false)}
        />
      )}

      {/* Floating panel */}
      {open && (
        <div
          ref={panelRef}
          role="dialog"
          data-jarvis=""
          aria-label="JARVIS quick chat"
          aria-modal="true"
          className={cn(
            "fixed bottom-20 right-4 z-50 max-sm:bottom-0 max-sm:right-0 max-sm:left-0 max-sm:w-full max-sm:max-w-full max-sm:rounded-b-none",
            "w-[460px] max-w-[calc(100vw-2rem)] h-[700px] max-h-[80dvh]",
            "rounded-[28px] flex flex-col overflow-hidden",
            "bg-[var(--md-sys-color-surface-container-low)]",
            "shadow-[0_4px_8px_3px_rgba(0,0,0,.15),0_1px_3px_rgba(0,0,0,.3)]"
          )}
          style={{ animation: "slideUpIn 200ms cubic-bezier(.2,0,0,1)" }}
        >
          {/* Panel header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--md-sys-color-outline-variant)] shrink-0">
            <div className="flex items-center gap-2">
              <div className="size-8 rounded-full bg-[var(--md-sys-color-tertiary-container)] flex items-center justify-center">
                <Icon name="auto_awesome" size={18} className="text-[var(--md-sys-color-on-tertiary-container)]" aria-hidden />
              </div>
              <span className="type-title-small font-semibold text-[var(--md-sys-color-on-surface)]">JARVIS</span>
            </div>
            <div className="flex items-center gap-1">
              <Link
                href="/workspace/agents/jarvis"
                className="type-label-medium text-[var(--md-sys-color-primary)] hover:underline px-2"
              >
                Open full chat
              </Link>
              <IconButton icon="close" label="Close JARVIS panel" onClick={() => setOpen(false)} />
            </div>
          </div>

          {/* Messages */}
          <div
            className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-3"
            id="jarvis-fab-messages"
            aria-live="polite"
          >
            {messages.length === 0 && (
              <div className="flex flex-col items-center justify-center h-full gap-3 text-center">
                <div className="size-12 rounded-full bg-[var(--md-sys-color-tertiary-container)] flex items-center justify-center">
                  <Icon name="auto_awesome" size={24} className="text-[var(--md-sys-color-on-tertiary-container)]" aria-hidden />
                </div>
                <p className="type-title-small text-[var(--md-sys-color-on-surface)]">Ask JARVIS anything</p>
                <p className="type-body-small text-[var(--md-sys-color-on-surface-variant)]">Academic guidance, compliance checks, document review.</p>
              </div>
            )}
            {messages.map((m) => (
              <div
                key={m.id}
                className={cn(
                  "flex",
                  m.role === "user" ? "justify-end" : "justify-start"
                )}
              >
                <div
                  className={cn(
                    "max-w-[80%] px-3 py-2 type-body-medium",
                    m.role === "user"
                      ? "rounded-[10px_10px_3px_10px] bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]"
                      : m.isError
                        ? "rounded-[3px_10px_10px_10px] bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)]"
                        : "rounded-[3px_10px_10px_10px] bg-[var(--md-sys-color-surface-container)] text-[var(--md-sys-color-on-surface)]"
                  )}
                >
                  {m.content || (
                    <span className="animate-pulse text-[var(--md-sys-color-on-surface-variant)]">Thinking…</span>
                  )}
                  {/* Retry button on failed messages */}
                  {m.role === "assistant" && m.isError && m.complete && (
                    <div className="mt-2 border-t border-[var(--md-sys-color-outline-variant)] pt-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={retry}
                        className="inline-flex h-6 items-center gap-1 rounded-md border border-[var(--md-sys-color-outline-variant)] px-1.5 type-label-small text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-high)] hover:text-[var(--md-sys-color-on-surface)] disabled:opacity-50 transition-colors"
                      >
                        <Icon name="refresh" size={18} aria-hidden />
                        Retry
                      </button>
                    </div>
                  )}
                  {/* Copy button only on successful, complete assistant messages with enough content */}
                  {m.role === "assistant" && m.complete && !m.isError && m.content.trim().length > 40 && (
                    <CopyButton content={m.content} />
                  )}
                </div>
              </div>
            ))}
            {error && (
              <p className="type-body-small text-[var(--md-sys-color-error)] text-center" role="alert">{error}</p>
            )}
            <div ref={endRef} />
          </div>

          {/* Input */}
          <div className="shrink-0 border-t border-[var(--md-sys-color-outline-variant)] px-3 py-2 flex items-end gap-2">
            <label htmlFor="jarvis-fab-input" className="sr-only">
              Ask JARVIS
            </label>
            <textarea
              ref={inputRef}
              id="jarvis-fab-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Ask JARVIS…"
              rows={2}
              maxLength={4000}
              disabled={busy}
              className={cn(
                "flex-1 max-h-32 min-h-10 resize-none rounded-[10px] px-3 py-2",
                "border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)]",
                "type-body-medium text-[var(--md-sys-color-on-surface)]",
                "placeholder:text-[var(--md-sys-color-on-surface-variant)]",
                "focus:outline-2 focus:outline-[var(--md-sys-color-primary)]",
                "disabled:opacity-50 transition-colors"
              )}
            />
            <IconButton
              icon="send"
              label="Send"
              disabled={busy || !input.trim()}
              onClick={() => void send()}
            />
          </div>
        </div>
      )}

      {/* FAB — hidden when panel open, modal/dialog open, or on mobile */}
      <div
        data-jarvis-fab=""
        className={cn("fixed bottom-6 right-6 z-30 max-sm:hidden", (open || modalOpen) ? "hidden" : "block")}
      >
        <Fab variant="jarvis" icon="auto_awesome" label="JARVIS" onClick={() => setOpen(true)} />
      </div>
    </>
  );
}

/** Inline copy button for successful assistant messages in the compact widget. */
function CopyButton({ content }: { content: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-2 border-t border-[var(--md-sys-color-outline-variant)] pt-2">
      <button
        type="button"
        className="inline-flex h-6 items-center gap-1 rounded-md border border-[var(--md-sys-color-outline-variant)] px-1.5 type-label-small text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-high)] hover:text-[var(--md-sys-color-on-surface)] transition-colors"
        onClick={() => {
          void navigator.clipboard.writeText(content).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          });
        }}
      >
        <Icon name={copied ? "check" : "content_copy"} size={18} aria-hidden />
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
