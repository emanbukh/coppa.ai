# coursefile.ai — Permanent Project Instructions

coursefile.ai ("AI Academic Compliance System") is a multi-tenant, multi-agent AI SaaS for academicians,
programme leaders and QA departments. Read `docs/BLUEPRINT.md` first, then the doc relevant to your task.

@AGENTS.md

## Stack (pinned — see docs/DECISIONS.md before changing)
Next.js 16.4 (App Router, `src/proxy.ts` replaces middleware) · React 19.3 · TypeScript 5 (strict +
`noUncheckedIndexedAccess`) · Tailwind 4 · shadcn/ui (base-ui primitives) · Lucide · Motion · Supabase
(Postgres 17, Auth, Storage, pgvector) · Anthropic SDK (`@anthropic-ai/sdk`) behind `src/lib/ai` adapter ·
Zod 4 · BullMQ + ioredis · Tiptap 3 · ExcelJS · docx · Vitest 5 · Playwright · Docker. Package manager: **pnpm**.

## Commands
| Task | Command |
|---|---|
| Dev server | `pnpm dev` |
| Local Supabase (ports 553xx) | `pnpm db:start` · reset: `pnpm db:reset` · types: `pnpm db:types` |
| Redis | `docker-compose up -d redis` |
| Worker | `pnpm worker` |
| Lint / types / unit | `pnpm lint` · `pnpm typecheck` · `pnpm test` (all three: `pnpm verify`) |
| DB RLS tests (pgTAP) | `pnpm test:db` |
| E2E | `pnpm test:e2e` (builds + serves on :3100; `E2E_WORKER=1` with worker running for queue test) |

## Permanent development rules
1. Build working functionality — no UI mockups, no buttons without behaviour, no fake data.
2. Modular architecture: domain logic in `src/lib/<domain>`, pure and unit-tested where possible.
3. Strict TypeScript; validate every external input (forms, JSON bodies, query strings, job payloads, env) with Zod.
4. Tenant isolation: every tenant table has `institution_id` + RLS. Query with the user-scoped client
   (`src/lib/supabase/server.ts#createClient`). The service client bypasses RLS — worker/system use only.
   Any RLS change requires a pgTAP test in `supabase/tests/database/`.
5. RBAC lives in `src/lib/rbac/roles.ts` and **must mirror** the RLS policies in `supabase/migrations/`.
6. Never hardcode credentials or API keys. New env vars go in `src/lib/env.ts` and `.env.example`.
7. **Never fabricate academic requirements.** Regulator values (credit hours, weightage rules, clause numbers)
   come only from versioned rulesets with a cited `sourceReference` and verification status. Unknown values are
   `null`/`[TO VERIFY]`. See `docs/ACADEMIC-RULES.md`.
8. Templates and rulesets are versioned and immutable once verified; publish a new version instead of editing.
9. After each phase run `pnpm verify`, `pnpm test:db` and `pnpm test:e2e`; fix failures before marking done.
10. Record blockers/unresolved issues in `docs/PROGRESS.md`; record architectural choices in `docs/DECISIONS.md`.
11. Preserve working functionality — run the full test suite before committing.
12. Commit after verified milestones (Conventional Commits).
13. Ask for human approval before destructive operations (dropping data, `db reset` on shared DBs, force-push,
    deleting storage) and before any production deployment.
14. Proceed autonomously on safe, reversible development decisions.
15. Never claim zero errors or production readiness without test evidence (paste the command output).

## Conventions
- Schema changes: new file in `supabase/migrations/` (never edit an applied migration) → `pnpm db:types`.
- Server-only modules import `"server-only"`. Client components are leaf components marked `"use client"`.
- Route handlers return `{ error: { code, message } }` via `src/lib/http/errors.ts`.
- Next.js 16 APIs differ from older versions: read `node_modules/next/dist/docs/` before using an unfamiliar API.
- AI calls go through `getLlmProvider()` only; default model `claude-opus-5-5`, configurable via env (`COURSEFILE_AI_MODEL`).
- Runtime academic agents (JARVIS, JEBAT, …) live in `src/lib/agents/` — they are product features and are
  unrelated to the Claude Code development subagents in `.claude/agents/`.

## Living documents (keep current)
`docs/PRODUCT-REQUIREMENTS.md`, `BLUEPRINT.md`, `ARCHITECTURE.md`, `DATABASE.md`, `API.md`, `AI-AGENTS.md`,
`UI-UX.md`, `ACADEMIC-RULES.md`, `SECURITY.md`, `TESTING.md`, `DEPLOYMENT.md`, `ROADMAP.md`, `PROGRESS.md`,
`DECISIONS.md`.
