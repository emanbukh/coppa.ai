# Testing — coursefile.ai

## Pyramid
| Layer | Tool | Location | Command | Needs |
|---|---|---|---|---|
| Static | ESLint (next core-web-vitals + TS), `tsc` strict | — | `pnpm lint`, `pnpm typecheck` | — |
| Unit | Vitest 5 | `tests/unit/*.test.ts` | `pnpm test` / `pnpm test:coverage` | — |
| Database/RLS | pgTAP via Supabase CLI | `supabase/tests/database/*.test.sql` | `pnpm test:db` | `pnpm db:start` |
| End-to-end | Playwright (Chromium desktop + Pixel 7) | `tests/e2e/*.spec.ts` | `pnpm test:e2e` | local Supabase, `.env.local` |
| Queue e2e | Playwright | `workspace.spec.ts` (background export) | `E2E_WORKER=1 pnpm test:e2e` | Redis + `pnpm worker` |

`pnpm verify` = lint + typecheck + unit. Phase completion requires all layers green.

## Current totals (end of Phase 5)
Unit 135 · pgTAP 144 · E2E 36 (incl. axe on 14 pages × 2 themes, CSP violation scan, TOTP 2FA with real codes,
API rate limiting) · routing eval 46 cases. E2E global setup clears local `rl:*` keys. Run e2e with
`HEALTH_CHECK_TOKEN=<any>` to exercise the deep health check; `E2E_PORT=3000` runs against `pnpm dev:all`. Every security-review finding has a regression test
(security.test.sql, templates.test.sql, phase3.test.sql, markdown.test.ts, knowledge.test.ts).

## What is covered (Phase 0)
- **Unit (48):** env validation; RBAC matrix & owner-assignment rule; agent registry & charter injection;
  JARVIS router (each specialist, ties, whole-word, prefix, numbered outcome codes); rulesets; outcome,
  mapping, assessment and SLT validators; Tiptap→blocks conversion; DOCX/XLSX rendering (re-parsed with
  ExcelJS); storage-path convention; Anthropic adapter with mocked SDK (request params, streaming, refusals).
- **Database (16):** see DATABASE.md § Verified by tests.
- **E2E (12):** landing + 7 agents + no horizontal overflow (desktop & mobile); auth redirect; health;
  invalid login; full journey sign-up → onboarding → create document → edit → save v2 → DOCX download →
  XLSX API; chat shows "AI provider is not configured" and restores the message; unauthenticated API 401s and
  unknown agent 404; background export queue → worker → Storage → signed download.

## Not yet covered (tracked)
- Live LLM responses (requires `ANTHROPIC_API_KEY`; adapter covered by mocked unit tests only).
- Role-specific UI (viewer read-only editor) — needs member-invite flow (Phase 1).
- Visual regression and axe accessibility scans (Phase 4).
- Load tests for chat streaming (Phase 5).

## Conventions
- Never weaken an assertion to pass; fix the product or file a bug in PROGRESS.md.
- Prefer role/label locators; use `data-testid` only where text is ambiguous.
- E2E creates unique users per run; local DB can be reset with `pnpm db:reset`.
