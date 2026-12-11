"use client";
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import Link from "next/link";
import { Fab, Icon, IconButton } from "@/components/m3";
import { cn } from "@/lib/utils";
import { useFocusTrap } from "@/lib/use-focus-trap";

interface CompactMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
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

  async function send() {
    const text = input.trim();
    if (!text || busy) return;
    setError(null);
    setBusy(true);
    setInput("");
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
            }
          } catch {
            // ignore malformed
          }
        }
      }
    } catch {
      setError("Connection lost.");
      setMessages((prev) => prev.filter((m) => m.id !== replyId));
    } finally {
      setBusy(false);
    }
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
          aria-hidden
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
                      : "rounded-[3px_10px_10px_10px] bg-[var(--md-sys-color-surface-container)] text-[var(--md-sys-color-on-surface)]"
                  )}
                >
                  {m.content || (
                    <span className="animate-pulse text-[var(--md-sys-color-on-surface-variant)]">Thinking…</span>
                  )}
                </div>
              </div>
            ))}
            {error && (
              <p className="type-body-small text-[var(--md-sys-color-error)] text-center">{error}</p>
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
