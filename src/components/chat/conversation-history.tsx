"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";
import { Icon } from "@/components/m3";

export interface HistoryItem {
  id: string;
  title: string;
  courseCode: string | null;
}

export const CONVERSATION_CREATED = "coppa:conversation-created";
export const CONVERSATION_DELETED = "coppa:conversation-deleted";
export type ConversationCreatedDetail = HistoryItem & { agentId: string };

/** Conversation list; new conversations appear immediately (event from the chat panel), no page reload. */
export function ConversationHistory({
  agentId,
  initial,
  activeId,
  search,
}: {
  agentId: string;
  initial: HistoryItem[];
  activeId: string | null;
  search: string;
}) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [current, setCurrent] = useState(activeId);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const editRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onCreated = (e: Event) => {
      const detail = (e as CustomEvent<ConversationCreatedDetail>).detail;
      if (detail.agentId !== agentId) return;
      setItems((prev) => [{ id: detail.id, title: detail.title, courseCode: detail.courseCode }, ...prev.filter((p) => p.id !== detail.id)]);
      setCurrent(detail.id);
    };
    window.addEventListener(CONVERSATION_CREATED, onCreated);
    return () => window.removeEventListener(CONVERSATION_CREATED, onCreated);
  }, [agentId]);

  // Focus the rename input when editing starts.
  useEffect(() => {
    if (editingId) editRef.current?.focus();
  }, [editingId]);

  // Filter items by search text (case-insensitive).
  const filtered = search.trim()
    ? items.filter((c) => c.title.toLowerCase().includes(search.trim().toLowerCase()) || c.courseCode?.toLowerCase().includes(search.trim().toLowerCase()))
    : items;

  function startRename(item: HistoryItem) {
    setEditingId(item.id);
    setEditValue(item.title);
  }

  async function commitRename(id: string) {
    const trimmed = editValue.trim();
    if (!trimmed || trimmed === items.find((i) => i.id === id)?.title) {
      setEditingId(null);
      return;
    }
    try {
      const res = await fetch(`/api/conversations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: trimmed }),
      });
      if (res.ok) {
        setItems((prev) => prev.map((c) => (c.id === id ? { ...c, title: trimmed } : c)));
      }
    } catch {
      // Silently fail -- item keeps old title.
    }
    setEditingId(null);
  }

  async function deleteConversation(item: HistoryItem) {
    if (!window.confirm(`Delete "${item.title}"? This cannot be undone.`)) return;
    try {
      const res = await fetch(`/api/conversations/${item.id}`, { method: "DELETE" });
      if (res.ok || res.status === 204) {
        setItems((prev) => prev.filter((c) => c.id !== item.id));
        // If the deleted conversation is the active one, navigate to the agent root.
        if (item.id === current) {
          router.push(`/workspace/agents/${agentId}`);
        }
        window.dispatchEvent(new CustomEvent(CONVERSATION_DELETED, { detail: { id: item.id, agentId } }));
      }
    } catch {
      // Silently fail.
    }
  }

  function onEditKeyDown(e: KeyboardEvent<HTMLInputElement>, id: string) {
    if (e.key === "Enter") {
      e.preventDefault();
      void commitRename(id);
    } else if (e.key === "Escape") {
      setEditingId(null);
    }
  }

  if (filtered.length === 0) {
    return (
      <p className="px-4 py-3 type-body-small text-[var(--md-sys-color-on-surface-variant)]">
        {search.trim() ? "No matching conversations." : "No conversations yet."}
      </p>
    );
  }

  return (
    <ul className="grid gap-0.5 px-2 py-1">
      {filtered.map((c) => (
        <li key={c.id} className="group relative">
          {editingId === c.id ? (
            <div className="flex items-center gap-1 px-3 py-2.5 rounded-xl bg-[var(--md-sys-color-surface-container-high)]">
              <label htmlFor={`rename-${c.id}`} className="sr-only">
                Rename conversation
              </label>
              <input
                ref={editRef}
                id={`rename-${c.id}`}
                type="text"
                value={editValue}
                onChange={(e) => setEditValue(e.target.value)}
                onKeyDown={(e) => onEditKeyDown(e, c.id)}
                onBlur={() => void commitRename(c.id)}
                maxLength={200}
                className="min-w-0 flex-1 bg-transparent type-title-small text-[var(--md-sys-color-on-surface)] outline-none"
              />
            </div>
          ) : (
            <Link
              href={`/workspace/agents/${agentId}?c=${c.id}`}
              className={cn(
                "flex flex-col gap-0.5 px-3 py-2.5 rounded-xl transition-colors pr-16",
                c.id === current
                  ? "bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]"
                  : "hover:bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)]"
              )}
            >
              <span className="type-title-small truncate">{c.title ?? "New conversation"}</span>
              {c.courseCode && (
                <span
                  className={cn(
                    "type-label-medium mt-0.5",
                    c.id === current ? "text-[var(--md-sys-color-on-secondary-container)]" : "text-[var(--md-sys-color-secondary)]"
                  )}
                >
                  {c.courseCode}
                </span>
              )}
            </Link>
          )}
          {/* Action buttons -- visible on hover or focus-within */}
          {editingId !== c.id && (
            <div
              className={cn(
                "absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-0.5",
                "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity"
              )}
            >
              <button
                type="button"
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); startRename(c); }}
                className="rounded-md p-1 hover:bg-[var(--md-sys-color-surface-container-highest)] transition-colors"
                aria-label={`Rename "${c.title}"`}
              >
                <Icon name="edit" size={18} aria-hidden />
              </button>
              <button
                type="button"
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); void deleteConversation(c); }}
                className="rounded-md p-1 hover:bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-error)] transition-colors"
                aria-label={`Delete "${c.title}"`}
              >
                <Icon name="delete" size={18} aria-hidden />
              </button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
