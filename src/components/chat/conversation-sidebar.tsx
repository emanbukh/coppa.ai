"use client";
import { useState } from "react";
import { SearchBar } from "@/components/m3";
import { ConversationHistory, type HistoryItem } from "./conversation-history";

/**
 * Client wrapper that wires the search bar to the conversation list.
 * The parent server component passes in the initial data; this component
 * owns the search state.
 */
export function ConversationSidebar({
  agentId,
  activeId,
  initial,
}: {
  agentId: string;
  activeId: string | null;
  initial: HistoryItem[];
}) {
  const [search, setSearch] = useState("");

  return (
    <>
      <div className="p-3">
        <SearchBar
          placeholder="Search conversations…"
          className="w-full"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search conversations"
        />
      </div>
      <div className="flex-1 overflow-y-auto">
        <ConversationHistory
          agentId={agentId}
          activeId={activeId}
          initial={initial}
          search={search}
        />
      </div>
    </>
  );
}
