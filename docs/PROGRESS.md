# Progress — coursefile.ai

## Phase 5 — Localhost readiness & hardening · ✅ Complete for local use (2026-12-01, branch `phase-5`)

### Delivered
- Localhost: `pnpm setup:local` (Docker check, Supabase, Redis, `.env.local` with 0600), `pnpm db:seed [--reset]`
  (demo institution, 4 role logins, curriculum, attainment, document; refuses non-local URLs), `pnpm dev:all`
  (web + worker), `pnpm db:backup`, deep health check, `pnpm load:test`, troubleshooting guide (DEPLOYMENT.md).
- Hardening: rate limiting (ADR-014), nonce-based CSP with zero violations across key pages (ADR-015), TOTP 2FA with
  institution policy and **database enforcement of personal 2FA** (ADR-016), structured JSON logs, CI dependency audit.
- Security review: 1 high, 2 medium, 5 low — fixed (two production follow-ups recorded: H-10, H-11).
- Bugs found by tests while building: invite→accept blank page (redirect loop in server-action render), 2FA bypass
  via server-action redirect render, Tiptap runtime styles vs CSP after client navigation, flaky timing tests.

### Verification evidence (final run)
| Check | Result |
|---|---|
| Lint / types | 0 errors, 0 warnings |
| Unit | **136/136** |
| Database (pgTAP) | **144/144** (8 files) |
| E2E (`E2E_WORKER=1`, `HEALTH_CHECK_TOKEN` set, desktop + mobile) | **36/36**, two consecutive runs |
| E2E against `pnpm dev:all` (public, CSP, 2FA) | passed |
| Load (local prod build, 20 concurrent, 15 s) | 1,323 req/s, p95 ≤ 25 ms, 0 errors (`/`, `/login`, `/api/health`) |
| `pnpm audit --prod` | no known vulnerabilities |

### Not verified / gaps
- Authenticated-page load testing; production-like infrastructure; live AI (no API key).
- 2FA recovery (no recovery codes) and security emails (no SMTP) — H-10.

## Phase 4 — CQI analytics, Bahasa Melayu, theming & accessibility · ✅ Complete (2026-12-01, branch `phase-4`)

### Delivered
- Attainment: per-course XLSX template; import aggregates in memory (no student data or file names stored);
  CLO/PLO attainment computed from score histograms with ruleset-configured threshold/target (null → shown as
  [TO VERIFY], never assumed); meter-list visualisation; CQI report document pre-filled with facts; agents receive
  the latest attainment summary as course context; delete/replace governed by roles.
- Bahasa Melayu for the app shell (type-checked dictionary), `<html lang>` follows locale; theme toggle
  (system/light/dark, no flash); reduced-motion support; sidebar scrolls on short screens (bug found by e2e).
- axe-core accessibility gate (WCAG 2.x A/AA serious+critical) on 14 pages × 2 themes — fixed avatar contrast and
  colour-only inline links.
- Security review: 1 high, 2 medium, 1 low — all fixed with regression tests; progressive-enhancement hardening.

### Verification evidence (final run, two consecutive e2e runs)
| Check | Result |
|---|---|
| Lint / types | 0 errors, 0 warnings |
| Unit | **125/125** |
| Database (pgTAP) | **131/131** (7 files) |
| E2E incl. accessibility (`E2E_WORKER=1`) | **31/31**, twice |
| Routing eval | 44/46 |
| `pnpm audit --prod` | no known vulnerabilities |

### Not verified / gaps
- Malay translations unreviewed by a native speaker; feature pages still English (see UI-UX.md coverage).
- Accessibility gate excludes moderate/minor issues; no screen-reader manual test yet.
- Programme-level PLO attainment across multiple courses is not aggregated yet (course-level only) — method needs SME input.
- Institution-specific results layouts not supported (coursefile.ai template only).
- Live AI (TUAH drafting CQI analysis) still unverified without an API key.

## Phase 3 — Review workflow & knowledge base · ✅ Complete (2026-12-01, branch `phase-3`)

### Delivered
- Review workflow enforced in the database: draft → in review (locked) → approved / changes requested; comments;
  reviewers approve the exact version they read; authors, submitters and editors cannot approve; editing an
  approved document returns it to draft (approval history and `approved_version` kept); dashboard queue
  "Awaiting your review"; exports labelled Approved only for the approved version.
- Knowledge base: PDF/DOCX/TXT/MD upload (≤10 MB, content-sniffed), worker extraction in an isolated
  memory-limited thread, chunking, Postgres full-text search (ADR-012), retry/delete, test search UI.
- Agents and drafting retrieve the top-5 institution passages, framed as untrusted data, cited as [S1]…;
  sources shown under replies.
- Security review: 2 high, 2 medium, 3 low — all fixed with regression tests.

### Verification evidence (final run)
| Check | Result |
|---|---|
| Lint / types | 0 errors, 0 warnings |
| Unit | **108/108** |
| Database (pgTAP) | **113/113** (6 files) |
| E2E (`E2E_WORKER=1`, desktop + mobile) | **24/24** (incl. real worker ingestion) |
| Routing eval | 44/46 (unchanged) |
| `pnpm audit --prod` | no known vulnerabilities |

### Not verified / gaps
- Agent answers with citations have **not** been observed with a live model (no API key).
- Retrieval quality is unmeasured: no labelled retrieval set yet; FTS has no semantic/cross-language matching.
- No OCR for scanned PDFs; no malware scanning of uploads (SECURITY H-9).
- Extraction isolation is a worker thread, not a separate process (H-8).

## Phase 2 — Templates, document checks & AI drafting · ✅ Complete (2026-12-01, branch `phase-2`)

### Delivered
- Versioned structural templates with the ruleset-style workflow (cited draft → QA verify → immutable → retire);
  "Adapt" UI to rename sections/columns to an institution's official form; 3 platform starters (no Table 4).
- Documents from templates, linked to courses; CLO tables pre-filled from course data; editor table support.
- Document checks driven by table purposes (assessment plan, CLO list, weekly plan) against the active ruleset
  and the linked course's CLOs.
- Course-aware agents (chat context chip; context stored on the conversation); "Draft with <agent>" structured
  drafting with preview → apply as new version; editor adopts newer server versions without losing unsaved edits.
- Markdown chat rendering (no raw HTML, no image loading); CSP image restrictions.
- Routing eval set (46 cases EN/BM) + `pnpm eval:routing`; router 42/46 → 44/46 via plural matching.
- Security review: 3 findings (2 medium, 1 low) fixed with regression tests.

### Verification evidence (final run)
| Check | Result |
|---|---|
| Lint / types | 0 errors, 0 warnings |
| Unit | **87/87** |
| Database (pgTAP) | **81/81** (5 files) |
| E2E (`E2E_WORKER=1`, desktop + mobile) | **21/21** |
| Routing eval | 44/46 (95.7%) — author-written set, optimistic |
| `pnpm audit --prod` | no known vulnerabilities |

### Not verified / gaps
- **No live LLM call has ever been made** (no API key): drafting quality, structured-output acceptance of
  `draftSchema` by the API, refusal behaviour and latency are untested. Adapter covered by mocked-SDK tests that
  run the SDK's real Zod→JSON-schema conversion.
- Markdown rendering is unit-tested but has not been seen with real model output.
- JARVIS LLM planner deferred (see AI-AGENTS.md); routing set needs real user requests (target ≥ 100).
- Table 4 template still blocked on SME field list (B-2).

## Phase 1 — Academic structure & team · ✅ Complete (2026-12-01, branch `phase-1`)

### Delivered
- Curriculum: programmes, PLOs (add/edit/delete), courses (with credits and programme), CLOs (add/edit/delete,
  taxonomy level from active ruleset), CLO–PLO matrix saved atomically (`replace_course_mappings`).
- Live validation panels on course and programme pages (outcome verbs, levels, unmapped CLOs, uncovered PLOs),
  labelled with the ruleset used and its verification status.
- Team: one-time invitation links (token hashed at rest, email-bound, 14-day expiry, single use), revoke,
  role changes, member removal, last-owner protection in the database; sign-up/sign-in return to the invite.
- Rulesets: platform baseline seeded in DB; cited draft rulesets; QA verification with DB-recorded verifier;
  immutability after verification; retire; per-institution active ruleset used by validators **and agents**.
- Audit log viewer (owner/admin/QA) with new events (programme/course/mapping/invitation/member/ruleset).
- Fixes: storage policy now denies malformed paths cleanly (was I-1); centralised open-redirect guard
  (rejects `//`, `/\`, control characters); outcome-verb detector no longer reads nouns as verbs
  ("linked **lists**" → C1 false positive found by e2e).

- Security review (independent subagent): 5 findings (1 high, 2 medium, 2 low) — all fixed with regression
  tests; see SECURITY.md § Review log.

### Verification evidence (final run)
| Check | Command | Result |
|---|---|---|
| Lint / types | `pnpm lint`, `pnpm typecheck` | 0 errors, 0 warnings |
| Unit | `pnpm test` | **64/64** |
| Database | `pnpm test:db` | **65/65** (rls, phase1, mappings, security) |
| E2E | `E2E_WORKER=1 pnpm test:e2e` | **15/15** (desktop + mobile; incl. Phase 0 regression suite) |
| Audit | `pnpm audit --prod` | no known vulnerabilities |

### Phase 1 gaps (carried forward)
- Invitations are delivered as copyable links — no email sending yet (needs SMTP/provider decision).
- Owner transfer is possible (owner promotes another member to owner, then leaves) but has no dedicated flow.
- Template management (structured document templates) moved to Phase 2, where it depends on SME inputs (B-2).
- Role-restricted UI is e2e-tested for the viewer role only.

## Phase 0 — Foundation · ✅ Complete (2026-12-01)

### Delivered (working, tested)
- Next.js 16.4.6 / React 19.3 / TS strict scaffold with shadcn/ui, Tailwind 4, "Scholar" design tokens.
- Supabase schema (17 tables, 5 enums, 5 functions), RLS on every table, private Storage bucket, generated types.
- Auth: sign-up, sign-in, sign-out, email callback; proxy-based session refresh and route gating.
- Institutions: create (creator = owner), switch active institution.
- 7 runtime agents, shared integrity charter, JARVIS keyword router with delegation, streaming chat API,
  persisted private conversations, history UI, stop/abort, clear 503 when AI is not configured.
- Documents: create, Tiptap editor, immutable versions with optimistic concurrency, version history.
- Exports: DOCX + XLSX (sync download; async via BullMQ worker → Storage → signed URL).
- Academic rules engine: cited, versioned rulesets; outcome/mapping/assessment/SLT validators.
- Audit log for create/save/export/chat. Security headers. Env validation.
- Governance: CLAUDE.md, 14 docs, 10 development subagents, CI workflow, Dockerfile (web + worker), compose.

### Verification evidence (2026-12-01, local macOS, Node 26.8.1)
| Check | Command | Result |
|---|---|---|
| Lint | `pnpm lint` | 0 errors, 0 warnings |
| Types | `pnpm typecheck` | 0 errors |
| Unit | `pnpm test` | 6 files, **48/48 passed** |
| RLS (pgTAP) | `pnpm test:db` | **16/16 passed** |
| E2E | `E2E_WORKER=1 pnpm test:e2e` | **12/12 passed** (desktop + mobile) |
| Prod build | `pnpm build` | success (also without env present) |
| Dependency audit | `pnpm audit --prod` | no known vulnerabilities (after `uuid` override) |
| Docker | `docker build --target web/worker` | both build; web container `/api/health` 200, runs as non-root |

Bugs found and fixed by tests during Phase 0: router failed to match numbered codes (`CLO2`); workspace pages
attempted static prerender when public env was absent at build time; corepack signature failure in the
Node 22.12 image (moved to Node 24 + pinned pnpm).

### Not verified / known gaps
- **Live LLM output not exercised** — no `ANTHROPIC_API_KEY` in this environment. Adapter is covered by
  mocked-SDK unit tests; the chat path is e2e-tested up to the provider boundary (503 path).
- CI workflow written but **not yet run on GitHub** (no remote configured).
- Containers not tested against Supabase from inside Docker (host networking); compose `app` profile untested.
- Role-restricted UI paths (viewer/lecturer in shared institution) are covered at the DB layer only; UI e2e
  needs the invite flow (Phase 1).

## Blockers & open issues
| # | Item | Owner | Blocks |
|---|---|---|---|
| B-1 | Need `ANTHROPIC_API_KEY` (and spend approval) to validate live agent behaviour & build eval sets | Human | Phase 2 quality work |
| B-2 | SME definitions: GSU, Table 4 field list, regulator parameters (ACADEMIC-RULES.md § SME items) | Human/SME | Phase 2 templates |
| B-3 | Embedding provider choice & DPA (ADR-007) | Human | Phase 3 RAG |
| B-4 | Data residency / hosting region decision (PRD Q4) | Human | Production |
| B-5 | GitHub remote for CI | Human | CI evidence |
| I-2 | Chat renders plain text (no Markdown) | frontend-developer | Phase 2 |
| I-4 | Supabase CLI 2.122 installed locally; 3.4 available | devops-engineer | — |

## Next: Phase 1 — Academic structure & team (see ROADMAP.md)
