# UI / UX — coursefile.ai

## Principles
Calm, premium, academic. Content first; chrome recedes. Every control does something; every state is designed.

## Design tokens (`src/app/globals.css`, "Scholar" palette)
| Token | Light | Use |
|---|---|---|
| `--primary` | deep indigo `oklch(0.36 0.14 270)` | Primary actions, links, brand |
| `--accent` | academic gold `oklch(0.93 0.06 85)` | Highlights, badges |
| `--background` / `--card` | near-white / white | Surfaces |
| `--muted-foreground` | slate | Secondary text |
| `--radius` | 0.75rem | Cards/inputs (`rounded-xl/2xl` for cards) |
Dark values are defined under `.dark`. **Theme toggle** (system → light → dark) in the sidebar and landing header;
choice in `localStorage` (`coursefile-theme`), applied before first paint by a constant inline script; works when storage
is blocked. Fonts: Geist Sans / Geist Mono.

## Components
shadcn/ui (style `base-nova`, base-ui primitives) in `src/components/ui`: button, input, label, card,
textarea, badge, separator, alert. Add more with `pnpm dlx shadcn@latest add <name>`.
Agent identity: `AgentAvatar` — two-letter monogram on a per-agent accent colour.

## Layout
- Public: header + hero + feature pillars + agent roster.
- Workspace: left sidebar (≥ md) / stacked header (< md): logo, institution switcher, role badge, nav,
  agent list, user + sign out. Content max-width 6xl with 16 px (mobile) / 32 px gutters.
- Agent page: chat column + history rail (right on ≥ lg, below on smaller screens).
- Document page: editor column + help & version history rail.

## Interaction patterns
- Forms: server actions with pending labels ("Creating…"), inline `role=alert` errors, preserved input on failure.
- Chat: Enter to send, Shift+Enter newline, Stop button aborts the stream, message restored if the request fails.
- Editor: explicit "Save version" (no silent autosave — each save is an auditable version); exports disabled while
  there are unsaved changes, to avoid exporting stale content.
- Motion: 180 ms fade/slide for new chat messages only; `MotionConfig reducedMotion="user"` honours the OS setting.
- Attainment meters (meter list per dataviz guidance): name · bar · figure per row, target tick, fill = state
  (accent met / danger not met / neutral), lighter same-hue track, status always icon + label, the table is the
  table view, each bar has an accessible name.
- Links inside running text are underlined (WCAG 1.4.1).

## Accessibility checklist (WCAG 2.2 AA)
Labels on all inputs (visible or `sr-only`) · icon buttons have `aria-label` · `aria-current` on active nav ·
`aria-live` chat region · toolbar `role=toolbar` with `aria-pressed` · contrast ≥ 4.5:1 · no horizontal scroll
at 375 px (e2e-tested on Pixel 7 for public pages).

## Language (Phase 4)
English and **Bahasa Melayu** via `coursefile_locale` cookie and `LocaleSwitch`; `<html lang>` follows the locale.
Dictionary `src/lib/i18n/dictionaries.ts` — Malay is type-checked for completeness against English.
**Coverage:** landing, sign-in/sign-up, onboarding, sidebar navigation, settings tabs, dashboard, theme control.
**Not yet translated:** curriculum, documents, editor, review, knowledge, rulesets/templates/members/audit pages,
validator messages, agent replies (agents already answer in Malay when addressed in Malay).
Malay strings were written by the developer and **need native-speaker academic review** before release.

## Accessibility testing
`tests/e2e/a11y.spec.ts` runs axe-core (WCAG 2.0/2.1/2.2 A & AA tags) on 3 public + 11 workspace pages in light
and dark themes and fails on serious/critical violations. Moderate/minor findings are not yet gated.
Fixed by it: agent avatar contrast (emerald/amber/sky/teal → 700), colour-only inline links.

## Copy
British/Malaysian English. AI disclaimers are short and factual ("AI drafts can be wrong. Verify requirements
against your official sources.").
