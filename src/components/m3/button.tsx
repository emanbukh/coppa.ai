import { cn } from "@/lib/utils";
import { Icon } from "./icon";

type ButtonVariant = "filled" | "tonal" | "outlined" | "text" | "danger";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: "default" | "small";
  icon?: string;
  href?: string;
}

const variantStyles: Record<ButtonVariant, string> = {
  filled: "bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] border-none",
  tonal: "bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] border-none",
  outlined: "bg-transparent text-[var(--md-sys-color-primary)] border border-[var(--md-sys-color-outline)]",
  text: "bg-transparent text-[var(--md-sys-color-primary)] border-none",
  danger: "bg-[var(--md-sys-color-error)] text-[var(--md-sys-color-on-error)] border-none",
};

export function Button({ variant = "filled", size = "default", icon, children, className, href, ...props }: ButtonProps) {
  const classes = cn(
    "inline-flex items-center justify-center gap-2 rounded-[20px] cursor-pointer whitespace-nowrap",
    "text-[14px] leading-[20px] tracking-[0.1px] font-medium",
    "transition-[background-color,box-shadow] duration-150",
    "focus-visible:outline-3 focus-visible:outline-[var(--md-sys-color-primary)] focus-visible:outline-offset-2",
    "disabled:opacity-38 disabled:pointer-events-none active:scale-[0.98]",
    size === "default" ? "h-10 px-6" : "h-8 px-4 text-[12px]",
    icon ? (size === "default" ? "pl-4" : "pl-3") : "",
    variantStyles[variant],
    className,
  );

  if (href) {
    const { type, disabled, ...rest } = props;
    if (disabled) {
      return <span className={cn(classes, "opacity-38 pointer-events-none")} aria-disabled="true">{icon && <Icon name={icon} size={18} />}{children}</span>;
    }
    return <a href={href} className={classes} {...(rest as React.AnchorHTMLAttributes<HTMLAnchorElement>)}>{icon && <Icon name={icon} size={18} />}{children}</a>;
  }
  return <button className={classes} {...props}>{icon && <Icon name={icon} size={18} />}{children}</button>;
}
