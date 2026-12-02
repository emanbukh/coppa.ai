# Architecture Decision Records — coursefile.ai

## ADR-001 Next.js 16 App Router + pnpm (2026-12-01) — Accepted
**Context:** Need SSR, server actions, streaming and route handlers in one TypeScript codebase.
**Decision:** Next.js 16.4.6, React 19.3, TypeScript 5 strict, pnpm 12. `src/proxy.ts` (Next 16 rename of
middleware). **Consequences:** Must consult bundled docs in `node_modules/next/dist/docs` for changed APIs.
TypeScript 7 (native) was available but not adopted yet: ecosystem (typescript-eslint, Next type plugin)
compatibility unproven.

## ADR-002 Supabase as system of record and security boundary (2026-12-01) — Accepted
**Decision:** Postgres RLS enforces tenancy and roles; app-level RBAC mirrors it for UX. Membership helpers are
SECURITY DEFINER with empty `search_path`. Institution creation via RPC to solve the first-owner bootstrap.
**Consequences:** Every policy needs pgTAP tests; RBAC and RLS must be changed together.

## ADR-003 Official Anthropic SDK behind a provider adapter instead of Vercel AI SDK (2026-12-01) — Accepted
**Context:** Brief allows "Vercel AI SDK or compatible provider adapters". **Decision:** Use `@anthropic-ai/sdk`
directly behind our own `LlmProvider` interface. **Why:** first-class access to current Claude features
(effort control, server-side refusal fallbacks, prompt caching, structured outputs) without an abstraction lag;
our interface keeps the app vendor-neutral. **Consequences:** Adding another vendor = one adapter file.

## ADR-004 Cache Components disabled for now (2026-12-01) — Accepted
**Context:** `create-next-app` 16.4 enables `cacheComponents` + `partialPrefetching`. Nearly all routes are
session- and tenant-scoped. **Decision:** Disable; revisit for public/marketing pages and shared reference data
in Phase 4. **Consequences:** Simpler auth code (no Suspense-wrapping of every cookie read).

## ADR-005 Default model claude-opus-5-5, configurable (2026-12-01) — Accepted
**Decision:** `COURSEFILE_AI_MODEL` (default `claude-opus-5-5`), `COURSEFILE_AI_EFFORT` (default `medium`). Server-side
fallbacks enabled. **Consequences:** Cost/latency tuning per route is an eval-driven Phase 2 task.

## ADR-006 Deterministic JARVIS router in Phase 0 (2026-12-01) — Accepted
**Decision:** Keyword scoring router (testable, zero latency/cost); ties stay with JARVIS. LLM planner deferred
to Phase 2 with a labelled routing eval set. **Consequences:** Some phrasing will route to JARVIS rather than a
specialist; JARVIS still answers.

## ADR-007 pgvector with 1024-dim embeddings; embedding provider TBD (2026-12-01) — Proposed
**Context:** Anthropic does not offer an embeddings endpoint. **Decision:** Schema uses `vector(1024)` + HNSW
cosine index; the embedding provider (e.g. Voyage AI or a self-hosted model) is chosen in Phase 3 with human
approval because it sends tenant documents to another processor. **Consequences:** Dimension may change via
migration if the chosen model differs.

## ADR-008 Rulesets are data with citations; validators are parameter-driven (2026-12-01) — Accepted
**Decision:** No regulator constant lives in code. Unknown values are `null` → `[TO VERIFY]`. Verified rulesets
are immutable. **Consequences:** Some checks (e.g. SLT totals) are inactive until a QA officer supplies and
verifies the constant — by design.

## ADR-009 Immutable document versions with optimistic concurrency (2026-12-01) — Accepted
**Decision:** Each save inserts `document_versions(version = n+1)`; client sends `baseVersion`; unique
constraint guards races. **Consequences:** Full history and auditability; storage grows with saves (acceptable;
compaction/retention policy later).

## ADR-010 BullMQ worker for heavy/async work (2026-12-01) — Accepted
**Decision:** Exports (and later ingestion/embeddings) run in a separate worker process via Redis. Direct
synchronous export remains for small documents. **Consequences:** Worker must be deployed on a long-running host.

## ADR-011 Local Supabase ports shifted to 553xx (2026-12-01) — Accepted
**Context:** Default 543xx ports were already in use on the development machine. **Decision:** Use 553xx.

## ADR-012 Knowledge base on Postgres full-text search; embeddings deferred (2026-12-01) — Accepted
**Context:** Phase 3 needs retrieval over institution documents. Anthropic has no embeddings endpoint; any
embedding provider becomes a new processor of tenant documents, which ADR-007 reserves for human approval, and
no provider was chosen. **Decision:** Ship retrieval on Postgres FTS (`tsvector` with the `simple` configuration
so English and Malay are both indexed without stemming), an OR query of distinctive terms
(`buildSearchQuery`), `ts_rank_cd` ranking, top-5 passages. Text never leaves Supabase except the passages
relevant to a request, sent to the already-approved AI provider. `knowledge_chunks.embedding` stays nullable
so hybrid (FTS + vector) retrieval can be added when a provider is approved. **Consequences:** No semantic
matching (synonyms/paraphrases/cross-language queries miss); no stemming. Retrieval quality must be measured
with a labelled retrieval set before and after adding embeddings.

## ADR-013 Review workflow enforced in the database (2026-12-01) — Accepted
**Decision:** Document status and approval columns can only change inside SECURITY DEFINER workflow functions
(guarded by a trigger and a transaction-local `coursefile.workflow` setting). Separation of duties: the author and
the submitter cannot approve. Documents under review are locked; editing an approved document returns it to
draft while keeping `approved_version` and the review history. **Consequences:** Any new status transition must
be added as a workflow function with pgTAP tests.

## ADR-014 Rate limiting: Redis fixed window with in-memory fallback (2026-12-01) — Accepted
**Decision:** `src/lib/rate-limit.ts` — atomic INCR+EXPIRE Lua script on a dedicated fail-fast Redis client; if Redis
is unreachable, a per-process memory window applies (protection degrades, requests never hang). Buckets: chat,
draft, uploads, imports, invitations (per user); sign-in (per address+email); sign-up (per address).
**Consequences:** Behind a proxy, `X-Forwarded-For` must be trustworthy. E2E global setup clears `rl:*` keys.

## ADR-015 Nonce-based CSP via proxy; no runtime-injected styles (2026-12-01) — Accepted
**Decision:** Per-request nonce + `strict-dynamic` for scripts; nonced `<style>` in production; `style-src-attr
'unsafe-inline'` for React/editor style attributes. Libraries must not inject `<style>` at runtime (nonces change on
client navigation) — Tiptap's base CSS is shipped in `globals.css` with `injectCSS: false`.
**Consequences:** All pages render dynamically (already the case). New UI libraries must be checked by `csp.spec.ts`.

## ADR-016 Two-factor authentication with database enforcement (2026-12-01) — Accepted
**Decision:** Supabase TOTP. Any enrolled user must reach aal2 (proxy + sign-in action + DAL). Institutions may
require 2FA for owners/admins; `has_role()` withholds owner/admin rights from aal1 sessions under that policy, and
only an aal2 owner can change it. The setup page lives at `/account/security`, outside the workspace gate.
**Consequences:** Server-action redirects render inside the POST (no proxy pass), so checks must live in the DAL —
found by e2e. Recovery codes are not implemented (Supabase TOTP has none); owners should enrol two authenticators.
