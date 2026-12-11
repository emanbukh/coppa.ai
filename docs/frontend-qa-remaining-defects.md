# Frontend QA — Remaining Defects

**Date:** 2026-12-11
**Commit:** `059901c` (18 defects fixed)
**Remaining:** 49 defects (27 medium, 22 low). None are release-blocking.

---

## Medium Severity (27)

| # | Component | Category | Description | Suggested Fix |
|---|---|---|---|---|
| 1 | `ui/button.tsx` | touch-target | All sizes below 44px minimum (default 32px, sm 28px, xs 24px, lg 36px) | Add `min-h-11` (44px) wrapper or increase base sizes; keep visual size via padding |
| 2 | `m3/filter-chip.tsx` | touch-target | 32px height, well below 44px | Increase to `h-10` (40px) minimum or add padding |
| 3 | `m3/button.tsx` | touch-target | Default 40px and small 32px both below 44px | Increase default to `h-11`, small to `h-9` minimum |
| 4 | `settings/members/page.tsx:85` | touch-target | `<summary>` for "Reset 2FA" has no min height | Add `min-h-11 py-2` to summary element |
| 5 | `settings/ai/page.tsx:253` | touch-target | Bare checkbox ~16px touch target | Wrap in a label with `min-h-11 flex items-center gap-2` |
| 6 | `m3/tabs.tsx` | keyboard | Missing arrow-key navigation per WAI-ARIA tabs pattern | Add `onKeyDown` for Left/Right arrows, `tabIndex` management, `aria-controls`/`id` pairs |
| 7 | `m3/tabs.tsx` | a11y | Missing `aria-controls`, `id`, and `tabIndex` on tab buttons | Same fix as #6 — implement full ARIA tabs pattern |
| 8 | `m3/fab.tsx` | disabled-state | No `disabled` prop or styling at all | Add `disabled` prop, render as inert `<span>` when disabled |
| 9 | `ui/button.tsx` | a11y | Icon-only sizes have no enforced `aria-label` | Add runtime warning or TypeScript overload requiring `aria-label` for icon sizes |
| 10 | `app-shell.tsx:49` | responsive | Nav mode hardcoded to "drawer" on SSR, causes layout flash (CLS) on mobile | Use `useSyncExternalStore` with media query to avoid hydration mismatch |
| 11 | `app-shell.tsx:101` | z-index | Mobile "New Coursefile" FAB at z-40 same as JARVIS scrim — both clickable | Raise scrim to z-45 or hide FAB when JARVIS panel is open |
| 12 | `nav-drawer.tsx:34` | overflow | No scroll handling; bottom section can be pushed off-screen | Add `overflow-y-auto` on the nav content area |
| 13 | `editor-shell.tsx:121` | responsive | Review/AI/history side panel `hidden sm:flex` — completely inaccessible on mobile | Add a bottom sheet or tab bar alternative for mobile viewports |
| 14 | `jarvis-fab.tsx:246` | responsive | FAB `max-sm:hidden` — mobile users cannot access quick chat | Provide mobile entry point (nav bar item or bottom sheet trigger) |
| 15 | `documents-new-sheet.tsx:20` | keyboard | Sheet does not auto-close on successful document creation | Watch `state` via `useEffect`, call `onClose()` on success |
| 16 | `mfa-enroll.tsx:23` | focus-trap | Focus not moved to new content on step transition (password → QR code) | Add `useEffect` + `ref.focus()` targeting first interactive element of step 2 |
| 17 | `jarvis-fab.tsx:122` | a11y | Scrim div has `onClick` but `aria-hidden` — inconsistent semantics | Remove `aria-hidden` or move dismiss to the dialog's backdrop role |
| 18 | `page.tsx (landing):208` | responsive | Header nav may overflow at 320px — no wrapping, no hamburger menu | Add hamburger menu below `sm` breakpoint; hide nav links into it |
| 19 | `page.tsx (landing):375` | a11y | Footer links only underlined on hover, violating WCAG 1.4.1 | Add `underline` class (not just `hover:underline`) |
| 20 | `auth-shell.tsx:23` | semantics | `<h2>` appears before `<h1>` in DOM — broken heading hierarchy | Change brand panel heading to `<p>` or visually-styled `<div>` |
| 21 | `auth-shell.tsx:9` | responsive | Card `max-w-sm` (384px) + padding exceeds 320px viewport | Add `max-w-[calc(100vw-2rem)]` to Card |
| 22 | `mfa/page.tsx:33` | semantics | `<h1>` nested inside `<CardTitle>` — likely invalid heading nesting | Use `<CardTitle>` alone or strip CardTitle wrapper |
| 23 | `invite/[token]/page.tsx:19` | semantics | Same `<h1>` inside `<CardTitle>` issue | Same fix as #22 |
| 24 | `pricing/page.tsx:212` | responsive | Comparison table forces horizontal scroll at 320px | Use card-based layout on mobile instead of table |
| 25 | `pricing/page.tsx:288` | navigation | Footer has no links — users at bottom have no navigation | Add home, privacy, terms links to footer |
| 26 | `m3/button.tsx:36` | navigation | Plain `<a>` instead of Next.js `Link` — full page reload on every CTA | Replace with `Link` from `next/link` when `href` is internal |
| 27 | Multiple pages | visual | Dual design token systems (M3 vs shadcn) create visual inconsistency | Unify to one token system or ensure M3 vars alias shadcn vars |

---

## Low Severity (22)

| # | Component | Category | Description | Suggested Fix |
|---|---|---|---|---|
| 1 | `app-shell.tsx:98` | responsive | FAB at `bottom-[5.5rem]` overlaps content by 8px at scroll end | Increase `pb-20` to `pb-24` or adjust FAB position |
| 2 | `nav-drawer.tsx:52` | a11y | Icon inside "New Coursefile" link not marked `aria-hidden` | Add `aria-hidden="true"` to the `<Icon>` component |
| 3 | `institution-switcher.tsx:18` | responsive | Select `h-9` (36px) below 44px mobile touch target | Increase to `h-11` |
| 4 | `sidebar.tsx:66` | a11y | User name link to security settings has no `aria-label` explaining destination | Add `aria-label="Account security settings"` |
| 5 | `sidebar.tsx:29` | responsive | Sidebar renders full-width on mobile, may conflict with AppShell's NavBar | Conditionally hide sidebar below `md` breakpoint if AppShell is active |
| 6 | `side-sheet.tsx:40,64` | a11y | Uses `aria-label` instead of `aria-labelledby` pointing to heading `id` | Add `id` to `<h2>`, use `aria-labelledby` on dialog |
| 7 | `mfa-enroll.tsx:11` | a11y | No dialog semantics on inline multi-step form | Add `role="group"` and `aria-label` to form container |
| 8 | `chat-panel.tsx:79` | a11y | `aria-label="Answer actions"` on `<div>` without `role` | Add `role="group"` |
| 9 | `jarvis-fab.tsx:145` | a11y | CSS animation ignores `prefers-reduced-motion` | Wrap in `matchMedia` check or use CSS class instead of inline style |
| 10 | `jarvis-fab.tsx:124` | z-index | Edge case: external portalled dialogs could compete with scrim z-40 | Minor — no action needed unless observed |
| 11 | `editor-shell.tsx:111` | keyboard | Panel divider has `role="separator"` but is not focusable or interactive | Remove `role="separator"` (it is decorative) |
| 12 | `review-panel.tsx:88` | a11y | Withdraw `ActionForm` missing `ariaLabel` | Add `ariaLabel="Withdraw from review"` |
| 13 | `ai-draft-panel.tsx:111` | a11y | `aria-label="Draft preview"` on `<div>` without `role` | Add `role="region"` |
| 14 | `action-form.tsx:65` | a11y | Confirmation checkbox has no `id`/`htmlFor` pairing | Add `id="confirm"` to checkbox |
| 15 | `auth-form.tsx:65` | validation | `fullName` field has no `minLength` — single character accepted | Add `minLength={2}` |
| 16 | `collapsible-form.tsx:30` | data-loss | Cancel unmounts children, destroying unsaved form data with no confirmation | Add confirm prompt if form has been touched |
| 17 | `file-upload.tsx:38` | validation | Empty MIME type `""` bypasses type validation | Validate by file extension as fallback when MIME is empty |
| 18 | `upload-review.tsx:115` | a11y | No `<form>` element — Enter key does not trigger generation | Wrap in `<form onSubmit>` |
| 19 | `ui/button.tsx:6` | visual | No `cursor-pointer` class (inconsistent with M3 buttons) | Add `cursor-pointer` to CVA base |
| 20 | `m3/button.tsx:13` | visual | No `:active` press feedback on any variant | Add `active:scale-[0.98]` or `active:brightness-90` |
| 21 | `m3/filter-chip.tsx:16` | visual | No hover state defined | Add `hover:bg-[var(--md-sys-color-on-surface)]/8` |
| 22 | Multiple pages | semantics | Missing `metadata` export on pricing, demo pages — no SEO title/description | Add `export const metadata` with title and description |
