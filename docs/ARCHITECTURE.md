# Architecture — coursefile.ai

## 1. System context
```
 Browser ──HTTPS──▶ Next.js 16 (web)  ──────────▶ Supabase (Auth · Postgres+RLS · Storage · pgvector)
   │                 │   │                                  ▲
   │  streamed text  │   └──▶ Anthropic API (Claude)        │ service role (validated jobs only)
   ◀─────────────────┘   └──▶ Redis (BullMQ) ──▶ Worker ────┘
```
- **web** (`next start` / `server.js` standalone): pages, server actions, route handlers, proxy.
- **worker** (`pnpm worker`): consumes BullMQ queues; renders exports; uploads to Storage.
- **Supabase**: the source of truth and the security boundary (RLS).
- **Redis**: job queue only (no application data).

## 2. Request flow & trust boundaries
1. `src/proxy.ts` refreshes the Supabase session cookie and redirects unauthenticated users away from
   `/workspace/**`. This is a convenience gate, not the security boundary.
2. Pages/actions/handlers call the **DAL** (`src/lib/auth/dal.ts`): `getCurrentUser()` (verifies JWT via
   `auth.getUser()`), `listMemberships()`, `requireMembership()`; permissions checked with `can()`.
3. All data access uses the **user-scoped Supabase client** ⇒ Postgres RLS enforces tenant isolation and
   role checks even if application code is wrong.
4. The **service client** (bypasses RLS) is used only by the worker, which re-validates the job payload and
   re-checks that the document belongs to the job's institution.

## 3. Multi-tenancy
- Tenant = `institutions` row. Membership = `memberships(institution_id, user_id, role)`.
- Every tenant table carries `institution_id`; policies use `is_member()` / `has_role()` (SECURITY DEFINER,
  `search_path=''`) to avoid recursive RLS.
- Active institution is chosen via an httpOnly cookie (`coursefile_institution`), always re-validated against the
  user's memberships server-side.
- Storage objects live under `<institution_id>/…`; storage policies check the first path segment.

## 4. AI subsystem
- `LlmProvider` interface (`src/lib/ai/types.ts`) decouples the app from vendors; `AnthropicProvider`
  implements it with the official SDK (streaming, effort control, server-side refusal fallbacks, prompt caching
  of the system prompt).
- Agents are data (`src/lib/agents/registry.ts`): codename, instructions, routing cues, document types.
  Every system prompt = **ACADEMIC_CHARTER** (integrity rules) + agent instructions + active ruleset summary +
  institution context.
- **JARVIS routing**: deterministic keyword scorer (`router.ts`) — whole-word, digit-tolerant, tie ⇒ stay
  with JARVIS. The chosen agent answers with a "delegated by JARVIS" note; routing is stored in message metadata.
- Chat endpoint streams plain-text chunks; headers carry `X-Conversation-Id`, `X-Agent-Id`.

## 5. Documents & exports
- `documents` (head row, `current_version`) + `document_versions` (append-only Tiptap JSON).
- Save = optimistic concurrency on `baseVersion` + unique `(document_id, version)` constraint.
- Export pipeline: Tiptap JSON → format-neutral `ExportDocument` (Zod-validated) → `docx` / `ExcelJS`.
  - GET `/api/documents/:id/export` — synchronous download.
  - POST `/api/documents/:id/export` — `jobs` row + BullMQ job → worker → Storage → signed URL via `/api/jobs/:id`.

## 6. Academic rules engine
- `Ruleset` (Zod) = key, semver, status, **sourceReference**, parameters. Validators are pure functions that
  read parameters (never hardcode regulator values). Unverified/unknown values yield `[TO VERIFY]` findings.
- Persisted in `academic_rulesets` (versioned, institution-scoped or global). The app currently injects the
  shipped `BASELINE_RULESET`; DB-backed selection arrives in Phase 1.

## 7. Configuration
`src/lib/env.ts` validates env with Zod. Public vars are `NEXT_PUBLIC_*`; secrets are server-only. Missing
Supabase config renders a setup notice; missing AI key yields HTTP 503 with a clear message.

## 8. Key quality attributes
| Attribute | Mechanism |
|---|---|
| Security | RLS + DAL + Zod + audit log + security headers + no service key in request path |
| Testability | Pure domain modules; pgTAP for RLS; Playwright against the real stack |
| Evolvability | Provider adapter; versioned rulesets/templates; forward-only migrations |
| Observability | Structured audit log; worker logs (APM/tracing planned Phase 5) |
