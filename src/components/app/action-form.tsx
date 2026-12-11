"use client";
import { useActionState, useEffect, useRef, startTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/actions/context";
import { cn } from "@/lib/utils";
import { useHydrated } from "@/lib/use-hydrated";

type Action = (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;

/**
 * Form bound to a server action returning ActionResult. Shows pending state,
 * errors (role=alert) and success messages (role=status). Inputs are kept on
 * error and cleared on success (unless resetOnSuccess=false).
 */
export function ActionForm({
  action,
  children,
  submitLabel,
  pendingLabel = "Saving…",
  variant = "default",
  size = "default",
  className,
  confirmMessage,
  resetOnSuccess = true,
  ariaLabel,
  readOnly = false,
}: {
  action: Action;
  children?: ReactNode;
  submitLabel: ReactNode;
  pendingLabel?: string;
  variant?: "default" | "outline" | "secondary" | "ghost" | "destructive";
  size?: "default" | "sm" | "xs";
  className?: string;
  /** Requires ticking a checkbox before destructive submissions. */
  confirmMessage?: string;
  resetOnSuccess?: boolean;
  ariaLabel?: string;
  /** Render fields without a submit button (for users without write permission). */
  readOnly?: boolean;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const hydrated = useHydrated();
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(action, null);

  useEffect(() => {
    if (state?.ok && resetOnSuccess) formRef.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <form
      ref={formRef}
      method="post"
      aria-label={ariaLabel}
      className={cn("grid gap-2", className)}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      {children}
      {confirmMessage && (
        <label htmlFor="confirm" className="flex items-center gap-2 text-xs text-muted-foreground">
          <input type="checkbox" id="confirm" name="confirm" required /> {confirmMessage}
        </label>
      )}
      <div className={cn("flex flex-wrap items-center gap-2", readOnly && "hidden")}>
        <Button type="submit" variant={variant} size={size} disabled={pending || !hydrated}>
          {pending ? pendingLabel : submitLabel}
        </Button>
        {state && !state.ok && (
          <p role="alert" className="text-sm text-destructive">
            {state.error}
          </p>
        )}
        {state?.ok && state.message && (
          <p role="status" className="text-sm text-primary">
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}
