"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { useFocusTrap } from "@/lib/use-focus-trap";
import { Icon } from "./icon";

interface SideSheetProps {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  title?: string;
  className?: string;
}

export function SideSheet({ open, onClose, children, title, className }: SideSheetProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  useFocusTrap(sheetRef, open);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };

    document.addEventListener("keydown", handleKeyDown);
    document.body.style.overflow = "hidden";

    // Focus the sheet when it opens
    sheetRef.current?.focus();

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={title ?? "Panel"}>
      {/* Scrim */}
      <div
        className="absolute inset-0 bg-black/32 transition-opacity duration-300"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Sheet */}
      <div
        ref={sheetRef}
        tabIndex={-1}
        className={cn(
          "relative flex flex-col bg-[var(--md-sys-color-surface-container-low)]",
          "shadow-xl outline-none",
          "translate-x-0 transition-transform duration-300",
          // Mobile: full screen. Desktop: 400px side sheet with rounded corner.
          "w-full h-full sm:w-[400px] sm:rounded-l-[28px]",
          className,
        )}
      >
        {/* Header */}
        <div className="flex h-[72px] shrink-0 items-center justify-between px-6">
          {title && (
            <h2 className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">
              {title}
            </h2>
          )}
          <button
            type="button"
            onClick={onClose}
            className={cn(
              "ml-auto flex h-10 w-10 items-center justify-center rounded-full",
              "text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-on-surface)]/8",
              "transition-colors duration-150 cursor-pointer",
              "focus-visible:outline-2 focus-visible:outline-[var(--md-sys-color-primary)]",
            )}
            aria-label="Close"
          >
            <Icon name="close" size={24} />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-6 pb-6">{children}</div>
      </div>
    </div>
  );
}
