"use client";
import { cn } from "@/lib/utils";
import { Icon } from "./icon";

interface FilterChipProps {
  label: string;
  selected: boolean;
  onClick: () => void;
}

export function FilterChip({ label, selected, onClick }: FilterChipProps) {
  return (
    <button
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        "inline-flex h-10 items-center gap-1 rounded-[8px] px-3 text-[14px] leading-[20px] font-medium tracking-[0.1px] cursor-pointer",
        "transition-[background-color,border-color] duration-150 hover:bg-[var(--md-sys-color-on-surface)]/8",
        "focus-visible:outline-3 focus-visible:outline-[var(--md-sys-color-primary)] focus-visible:outline-offset-2",
        selected ? "bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] border-none"
          : "bg-transparent text-[var(--md-sys-color-on-surface-variant)] border border-[var(--md-sys-color-outline)]",
      )}
    >
      {selected && <Icon name="check" size={18} />}
      {label}
    </button>
  );
}
