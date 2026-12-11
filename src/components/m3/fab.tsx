import { cn } from "@/lib/utils";
import { Icon } from "./icon";

interface FabProps {
  icon: string;
  label: string;
  variant?: "primary" | "jarvis";
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
}

const variantStyles: Record<"primary" | "jarvis", string> = {
  primary:
    "bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] hover:shadow-lg",
  jarvis:
    "bg-[var(--md-sys-color-tertiary-container)] text-[var(--md-sys-color-on-tertiary-container)] hover:shadow-lg",
};

const baseClasses =
  "inline-flex h-14 items-center gap-3 rounded-[16px] px-4 shadow-md " +
  "text-[14px] leading-[20px] tracking-[0.1px] font-medium whitespace-nowrap " +
  "transition-[background-color,box-shadow] duration-150 cursor-pointer " +
  "focus-visible:outline-3 focus-visible:outline-[var(--md-sys-color-primary)] focus-visible:outline-offset-2";

export function Fab({ icon, label, variant = "primary", href, onClick, disabled, className }: FabProps) {
  const classes = cn(baseClasses, variantStyles[variant], disabled && "opacity-50 pointer-events-none", className);

  if (href) {
    return (
      <a href={href} className={classes} aria-disabled={disabled || undefined}>
        <Icon name={icon} size={24} />
        {label}
      </a>
    );
  }

  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-disabled={disabled || undefined} className={classes}>
      <Icon name={icon} size={24} />
      {label}
    </button>
  );
}
