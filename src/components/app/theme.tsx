"use client";
import { useSyncExternalStore } from "react";
import { MotionConfig } from "motion/react";
import { Icon } from "@/components/m3/icon";
import { Button } from "@/components/ui/button";

export type ThemeChoice = "system" | "light" | "dark";
const KEY = "coursefile-theme";

/** Runs before paint (inline in <head>) to avoid a flash of the wrong theme. Must stay dependency-free. */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("${KEY}");var d=t==="dark"||((!t||t==="system")&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);}catch(e){}})();`;

function read(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

const listeners = new Set<() => void>();
function subscribe(cb: () => void) {
  listeners.add(cb);
  const mq = matchMedia("(prefers-color-scheme: dark)");
  mq.addEventListener("change", cb);
  return () => {
    listeners.delete(cb);
    mq.removeEventListener("change", cb);
  };
}

function apply(choice: ThemeChoice) {
  try {
    localStorage.setItem(KEY, choice);
  } catch {
    // Storage blocked: the choice still applies for this page view.
  }
  const dark = choice === "dark" || (choice === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  listeners.forEach((l) => l());
}

const NEXT: Record<ThemeChoice, ThemeChoice> = { system: "light", light: "dark", dark: "system" };
const ICON_NAME: Record<ThemeChoice, string> = { system: "monitor", light: "light_mode", dark: "dark_mode" };
export interface ThemeLabels {
  label: string;
  system: string;
  light: string;
  dark: string;
}
const DEFAULT_LABELS: ThemeLabels = { label: "Theme", system: "system", light: "light", dark: "dark" };

export function ThemeToggle({ labels = DEFAULT_LABELS }: { labels?: ThemeLabels }) {
  const choice = useSyncExternalStore(subscribe, read, () => "system" as ThemeChoice);
  return (
    <Button type="button" variant="ghost" size="sm" onClick={() => apply(NEXT[choice])} aria-label={`${labels.label}: ${labels[choice]}`}>
      <Icon name={ICON_NAME[choice]} size={18} aria-hidden /> <span className="text-xs">{labels[choice]}</span>
    </Button>
  );
}

/** Theme toggle styled to match M3 nav drawer items. */
export function NavThemeToggle() {
  const choice = useSyncExternalStore(subscribe, read, () => "system" as ThemeChoice);
  const label = DEFAULT_LABELS[choice];
  return (
    <button
      type="button"
      onClick={() => apply(NEXT[choice])}
      aria-label={`Theme: ${label}`}
      className="flex h-11 w-full items-center gap-3 rounded-full px-4 text-[14px] leading-[20px] tracking-[0.1px] font-medium transition-colors duration-150 cursor-pointer text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-variant)] focus-visible:outline-3 focus-visible:outline-offset-2"
    >
      <Icon name={ICON_NAME[choice]} size={24} />
      {label.charAt(0).toUpperCase() + label.slice(1)} theme
    </button>
  );
}

/** Respect the OS "reduce motion" setting for all Motion animations. */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
