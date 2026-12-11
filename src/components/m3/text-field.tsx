"use client";
import { useState, useId } from "react";
import { cn } from "@/lib/utils";

interface TextFieldProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "size"> {
  label: string;
  error?: string;
}

export function TextField({ label, error, className, ...props }: TextFieldProps) {
  const id = useId();
  const [focused, setFocused] = useState(false);
  const hasValue = props.value != null && props.value !== "" || props.defaultValue != null && props.defaultValue !== "";
  const floated = focused || hasValue;

  return (
    <div className={cn("relative", className)}>
      <input
        id={id}
        className={cn(
          "peer h-14 w-full rounded-[4px] border bg-transparent px-4 pt-4 text-[16px] leading-[24px] tracking-[0.5px]",
          "text-[var(--md-sys-color-on-surface)] outline-none transition-colors duration-150",
          error ? "border-[var(--md-sys-color-error)]"
            : focused ? "border-2 border-[var(--md-sys-color-primary)]"
            : "border-[var(--md-sys-color-outline)]",
        )}
        onFocus={(e) => { setFocused(true); props.onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); props.onBlur?.(e); }}
        {...props}
      />
      <label
        htmlFor={id}
        className={cn(
          "absolute left-3 transition-all duration-150 pointer-events-none",
          "text-[var(--md-sys-color-on-surface-variant)]",
          floated ? "top-1 text-[12px] leading-[16px] px-1 bg-[var(--md-sys-color-surface)]"
            : "top-4 text-[16px] leading-[24px]",
          error && "text-[var(--md-sys-color-error)]",
          focused && !error && "text-[var(--md-sys-color-primary)]",
        )}
      >
        {label}
      </label>
      {error && <p role="alert" className="mt-1 text-[12px] leading-[16px] text-[var(--md-sys-color-error)]">{error}</p>}
    </div>
  );
}
