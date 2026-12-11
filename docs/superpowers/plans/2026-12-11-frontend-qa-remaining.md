# Frontend QA Remaining Defects — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the 10 remaining frontend QA defects identified in the audit (6 medium, 4 low).

**Architecture:** All changes are isolated per-component. No new dependencies. Touch-target changes use min-height wrappers to preserve visual design. The ARIA tabs fix is the most complex — requires keyboard handler and id management. The landing page hamburger is a new client component.

**Tech Stack:** Next.js 16, React 19, Tailwind 4, shadcn/ui, M3 components, Vitest, Playwright

---

### Task 1: Touch targets — ui/button.tsx

**Files:**
- Modify: `src/components/ui/button.tsx:22-32`

The shadcn Button has sizes h-8 (32px), h-7 (28px), h-6 (24px), h-9 (36px). WCAG 2.5.8 requires 44px minimum on mobile. Rather than changing visual height (would break dense desktop UI), add `min-h-11` to ensure the touch target meets 44px while keeping the visual compact.

- [ ] **Step 1: Update size variants**

In `src/components/ui/button.tsx`, update the `size` variants in the CVA config:

```typescript
size: {
  default:
    "h-8 min-h-11 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
  xs: "h-6 min-h-11 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
  sm: "h-7 min-h-11 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
  lg: "h-9 min-h-11 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
  icon: "size-8 min-h-11 min-w-11",
  "icon-xs":
    "size-6 min-h-11 min-w-11 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
  "icon-sm":
    "size-7 min-h-11 min-w-11 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg",
  "icon-lg": "size-9 min-h-11 min-w-11",
},
```

- [ ] **Step 2: Run typecheck**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 3: Run tests**

Run: `pnpm test`
Expected: All pass — no component tests reference specific button heights

- [ ] **Step 4: Commit**

```bash
git add src/components/ui/button.tsx
git commit -m "fix(a11y): add min-h-11 touch targets to ui/button sizes"
```

---

### Task 2: Touch targets — m3/button.tsx

**Files:**
- Modify: `src/components/m3/button.tsx:28`

The M3 Button has h-10 (40px) default and h-8 (32px) small. Increase to h-11 (44px) and h-10 (40px).

- [ ] **Step 1: Update size classes**

In `src/components/m3/button.tsx`, change line 28:

```typescript
size === "default" ? "h-11 px-6" : "h-10 px-4 text-[12px]",
```

- [ ] **Step 2: Run typecheck**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src/components/m3/button.tsx
git commit -m "fix(a11y): increase m3 button touch targets to 44px/40px"
```

---

### Task 3: ARIA Tabs pattern — m3/tabs.tsx

**Files:**
- Modify: `src/components/m3/tabs.tsx`

The current Tabs component has `role="tablist"` and `role="tab"` but is missing:
- Arrow Left/Right keyboard navigation between tabs
- `tabIndex` management (only active tab gets `tabIndex={0}`, others get `-1`)
- `id` and `aria-controls` linking tabs to panels

- [ ] **Step 1: Rewrite Tabs with full ARIA pattern**

Replace the entire contents of `src/components/m3/tabs.tsx`:

```tsx
"use client";

import { useId, useRef, useCallback } from "react";
import { cn } from "@/lib/utils";

interface Tab {
  id: string;
  label: string;
}

interface TabsProps {
  tabs: Tab[];
  active: string;
  onChange: (id: string) => void;
  className?: string;
  /** Prefix used for aria-controls. The panel should have id=`${panelIdPrefix}${tab.id}` */
  panelIdPrefix?: string;
}

export function Tabs({ tabs, active, onChange, className, panelIdPrefix }: TabsProps) {
  const instanceId = useId();
  const listRef = useRef<HTMLDivElement>(null);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      const idx = tabs.findIndex((t) => t.id === active);
      if (idx === -1) return;

      let next: number | null = null;
      if (e.key === "ArrowRight") next = (idx + 1) % tabs.length;
      else if (e.key === "ArrowLeft") next = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = tabs.length - 1;

      if (next !== null) {
        e.preventDefault();
        const nextTab = tabs[next]!;
        onChange(nextTab.id);
        const btn = listRef.current?.querySelector<HTMLElement>(`[data-tab-id="${nextTab.id}"]`);
        btn?.focus();
      }
    },
    [tabs, active, onChange],
  );

  return (
    <div
      ref={listRef}
      role="tablist"
      onKeyDown={handleKeyDown}
      className={cn(
        "flex h-12 items-end border-b border-[var(--md-sys-color-outline-variant)]",
        className,
      )}
    >
      {tabs.map((tab) => {
        const isActive = tab.id === active;
        const tabElId = `${instanceId}-tab-${tab.id}`;
        const panelId = panelIdPrefix ? `${panelIdPrefix}${tab.id}` : undefined;
        return (
          <button
            key={tab.id}
            id={tabElId}
            data-tab-id={tab.id}
            role="tab"
            aria-selected={isActive}
            aria-controls={panelId}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onChange(tab.id)}
            className={cn(
              "relative flex h-12 min-w-[90px] items-center justify-center px-4",
              "text-[14px] leading-[20px] tracking-[0.1px] font-medium",
              "cursor-pointer transition-colors duration-150",
              "focus-visible:outline-2 focus-visible:outline-[var(--md-sys-color-primary)] focus-visible:outline-offset-[-2px]",
              isActive
                ? "text-[var(--md-sys-color-primary)]"
                : "text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)]",
            )}
          >
            {tab.label}
            {isActive && (
              <span
                className="absolute bottom-0 left-0 right-0 h-[3px] rounded-t-[3px] bg-[var(--md-sys-color-primary)]"
                aria-hidden="true"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
```

- [ ] **Step 2: Run typecheck**

Run: `pnpm typecheck`
Expected: PASS — the new `panelIdPrefix` prop is optional, so all existing consumers compile without changes.

- [ ] **Step 3: Run tests**

Run: `pnpm test`
Expected: All pass

- [ ] **Step 4: Commit**

```bash
git add src/components/m3/tabs.tsx
git commit -m "fix(a11y): implement full WAI-ARIA tabs pattern with keyboard nav"
```

---

### Task 4: M3 Button — use Next.js Link for internal hrefs

**Files:**
- Modify: `src/components/m3/button.tsx`

The M3 Button renders a plain `<a>` when `href` is provided, causing full page reloads. Replace with Next.js `Link` for internal paths (starting with `/`).

- [ ] **Step 1: Add Link import and update anchor branch**

At the top of `src/components/m3/button.tsx`, add:

```tsx
import Link from "next/link";
```

Then in the `if (href)` branch, replace the anchor rendering:

```tsx
if (href) {
  const { type, disabled, ...rest } = props;
  if (disabled) {
    return <span className={cn(classes, "opacity-38 pointer-events-none")} aria-disabled="true">{icon && <Icon name={icon} size={18} />}{children}</span>;
  }
  const isInternal = href.startsWith("/");
  if (isInternal) {
    return <Link href={href} className={classes} {...(rest as React.AnchorHTMLAttributes<HTMLAnchorElement>)}>{icon && <Icon name={icon} size={18} />}{children}</Link>;
  }
  return <a href={href} className={classes} {...(rest as React.AnchorHTMLAttributes<HTMLAnchorElement>)}>{icon && <Icon name={icon} size={18} />}{children}</a>;
}
```

- [ ] **Step 2: Run typecheck**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src/components/m3/button.tsx
git commit -m "fix: use Next.js Link for internal hrefs in M3 Button"
```

---

### Task 5: MFA enroll — focus management on step transition

**Files:**
- Modify: `src/components/settings/mfa-enroll.tsx`

When the user completes step 1 (password), the QR code and TOTP input appear (step 2). Focus should move to the TOTP input so keyboard/screen reader users know the UI changed.

- [ ] **Step 1: Read the current file**

Read `src/components/settings/mfa-enroll.tsx` to understand the step transition logic. The key is when `enroll?.ok` becomes truthy — that's the transition from step 1 to step 2.

- [ ] **Step 2: Add a ref and useEffect for focus**

Add a `useRef` for the TOTP code input and a `useEffect` that fires when `enroll?.ok` becomes truthy:

```tsx
const codeRef = useRef<HTMLInputElement>(null);

useEffect(() => {
  if (enroll?.ok) {
    // Small delay to ensure the DOM has updated
    setTimeout(() => codeRef.current?.focus(), 100);
  }
}, [enroll?.ok]);
```

Then add `ref={codeRef}` to the TOTP code `<Input>` element in step 2.

- [ ] **Step 3: Run typecheck**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/components/settings/mfa-enroll.tsx
git commit -m "fix(a11y): move focus to TOTP input on MFA enroll step transition"
```

---

### Task 6: Collapsible form — confirm before discarding unsaved data

**Files:**
- Modify: `src/components/programmes/collapsible-form.tsx`

When the user clicks "Cancel" on a collapsible form, the children unmount immediately, destroying any typed data. Add a `window.confirm` guard.

- [ ] **Step 1: Read the current file**

Read `src/components/programmes/collapsible-form.tsx` to understand the cancel handler.

- [ ] **Step 2: Add a touched ref and confirm guard**

Add a ref to track if any input inside the form has been changed, and guard the cancel:

```tsx
const touchedRef = useRef(false);

const handleCancel = () => {
  if (touchedRef.current && !window.confirm("Discard unsaved changes?")) return;
  touchedRef.current = false;
  setOpen(false);
};
```

On the wrapper div that contains the children, add an `onInput` listener:

```tsx
<div onInput={() => { touchedRef.current = true; }}>
  {children}
</div>
```

Replace the Cancel button's `onClick={() => setOpen(false)}` with `onClick={handleCancel}`.

- [ ] **Step 3: Run typecheck**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/components/programmes/collapsible-form.tsx
git commit -m "fix: confirm before discarding unsaved data in collapsible form"
```

---

### Task 7: Upload review — wrap in form element

**Files:**
- Modify: `src/components/upload/upload-review.tsx`

The component has no `<form>` wrapper, so pressing Enter in a text field does not trigger generation. Wrap the editable section in a `<form>` with `onSubmit`.

- [ ] **Step 1: Read the current file**

Read `src/components/upload/upload-review.tsx` to find the generate button and the outer container.

- [ ] **Step 2: Wrap in form**

Find the outer container that holds the text fields and the Generate button. Wrap it in a `<form>`:

```tsx
<form onSubmit={(e) => { e.preventDefault(); handleGenerate(); }}>
  {/* existing fields and generate button */}
</form>
```

Change the Generate button from `type="button"` to `type="submit"`.

- [ ] **Step 3: Run typecheck**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/components/upload/upload-review.tsx
git commit -m "fix(a11y): wrap upload-review in form for Enter key submission"
```

---

### Task 8: Landing page — mobile hamburger menu

**Files:**
- Create: `src/components/app/mobile-menu.tsx`
- Modify: `src/app/page.tsx`

On viewports below `sm` (640px), Pricing and Demo nav links are hidden with no alternative. Add a hamburger menu button that opens a dropdown.

- [ ] **Step 1: Create mobile menu component**

Create `src/components/app/mobile-menu.tsx`:

```tsx
"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

interface MobileMenuProps {
  links: { href: string; label: string }[];
}

export function MobileMenu({ links }: MobileMenuProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative sm:hidden">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label="Menu"
      >
        <svg className="size-5" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" aria-hidden="true">
          {open ? (
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          ) : (
            <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
          )}
        </svg>
      </Button>
      {open && (
        <div className="absolute right-0 top-full mt-2 w-48 rounded-lg border bg-card p-2 shadow-lg z-50">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setOpen(false)}
              className="block rounded-md px-3 py-2 text-sm font-medium text-foreground hover:bg-muted"
            >
              {link.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Integrate into landing page**

In `src/app/page.tsx`, import the new component:

```tsx
import { MobileMenu } from "@/components/app/mobile-menu";
```

In the header `<nav>`, add the MobileMenu before the existing links:

```tsx
<nav className="flex items-center gap-2">
  <MobileMenu links={[
    { href: "/pricing", label: t("nav.pricing") },
    { href: "/demo", label: t("nav.demo") },
    { href: "/login", label: t("nav.signIn") },
    { href: "/signup", label: t("nav.getStarted") },
  ]} />
  {/* existing desktop links unchanged */}
</nav>
```

- [ ] **Step 3: Run typecheck**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 4: Run tests**

Run: `pnpm test`
Expected: All pass

- [ ] **Step 5: Commit**

```bash
git add src/components/app/mobile-menu.tsx src/app/page.tsx
git commit -m "fix(responsive): add hamburger menu for mobile landing page nav"
```

---

### Task 9: Final verification

- [ ] **Step 1: Run full verification suite**

```bash
pnpm verify
```

Expected: typecheck, lint, and unit tests all pass.

- [ ] **Step 2: Update defect register**

Update `docs/frontend-qa-remaining-defects.md` to mark all fixed items. The only genuinely remaining item after this plan is M27 (dual design token unification) which is a design decision, not a code fix.

- [ ] **Step 3: Final commit**

```bash
git add docs/frontend-qa-remaining-defects.md
git commit -m "docs: update frontend QA defect register — all actionable items resolved"
```
