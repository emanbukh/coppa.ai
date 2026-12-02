# Security — coursefile.ai

## Threat model (summary)
| Threat | Mitigation | Evidence |
|---|---|---|
| Cross-tenant data access (IDOR) | RLS on every tenant table; **composite tenant FKs** (child.institution_id = parent.institution_id); queries also filter by active `institution_id`; ids validated as UUIDs | pgTAP: cross-tenant read/insert denied; F3 regressions |
| Privilege escalation via membership | Owner rows writable only by owners; admins cannot grant `owner`; membership user/institution immutable; last owner protected; invitations email-bound to a **confirmed** address; institution creation only via definer RPC | pgTAP: self-join denied; F1/F4 regressions |
| Service-role key misuse | `createServiceClient()` only in worker; worker re-validates payload & tenant | Code review rule (CLAUDE.md) |
| Session theft / fixation | Supabase httpOnly cookies, refreshed in proxy; `getUser()` verifies JWT server-side | — |
| Open redirect | `next` params accepted only as same-origin relative paths | `safeNext()` in auth actions, callback |
| CSRF | Server actions have built-in origin checks; route handlers use JSON bodies + SameSite=Lax cookies | Hardening item H-3 |
| Prompt injection / data exfiltration via AI | Retrieved knowledge passages framed as data with sanitised delimiters/titles; only owner/admin/QA can upload sources; agents have no tools; context = user's own conversation, institution name, active ruleset, and course data every member can already read; AI drafts are preview-only until the author applies them; chat Markdown never loads images and raw HTML is off; CSP `img-src 'self' data: blob:` | Unit: markdown.test.ts; e2e: CSP header. Re-assess when RAG lands (Phase 3) |
| Fabricated academic requirements | Rulesets with citations + status; `[TO VERIFY]` policy | Unit tests on ruleset/validators |
| Secret leakage | Env via Zod; `.env*` git-ignored except `.env.example`; no keys in code | `git grep` check in review |
| Clickjacking / sniffing | `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` | next.config.ts |
| Tampering with history | `document_versions` & `audit_logs` have no update/delete policies | pgTAP (audit hidden from viewers) |

## Roles & permissions
See `src/lib/rbac/roles.ts` (application) and DATABASE.md § RLS (database). They must stay in sync.

## Data protection
- Conversations are private per user (not visible to admins in-app). Audit logs record metadata, not message
  content.
- AI provider receives: system prompt (charter, agent role, ruleset summary, institution name, user role) and the
  conversation's last 30 turns. Document content is not sent in Phase 0.
- Data residency, DPA with AI provider, and retention policy: **open item** (PRODUCT-REQUIREMENTS Q4).

## Hardening backlog
- H-8 Run document extraction in a separate process/container (currently a memory-limited thread in the worker process).
- H-9 Malware scanning of uploaded files before storage (not currently performed).
- ~~H-1 Rate limiting~~ — Phase 5 (ADR-014).
- ~~H-2 Full nonce-based CSP~~ — Phase 5 (ADR-015).
- H-3 Explicit Origin check on state-changing route handlers.
- ~~H-4 Storage policy: guard non-UUID first path segments~~ — fixed in Phase 1 (`try_uuid`).
- ~~H-5 Dependency scanning in CI~~ — `pnpm audit --prod` step added (Dependabot still open).
- ~~H-6 MFA~~ — Phase 5 (ADR-016), enforced in the database.
- H-10 Recovery for lost authenticators (Supabase TOTP has no recovery codes): owner-assisted reset flow + email
  notifications on factor changes (needs SMTP decision).
- H-11 Production: forward real client IPs to Supabase Auth or raise its per-IP limits (P5-M2).
- H-7 Upgrade Supabase CLI (v2.122 installed; v3.4 available).

## Review log
| Date | Scope | Findings | Status |
|---|---|---|---|
| 2026-12-01 | Phase 0 foundation (self-review) | H-1…H-7 above | H-4 fixed; others open, scheduled |
| 2026-12-01 | Phase 1 diff (security-engineer subagent, independent read; findings reproduced against local DB) | F1 HIGH admin could demote/remove owners via direct PostgREST update (pre-existing Phase 0 policy gap, made reachable by member management) · F2 MED ruleset verifier/timestamps editable after verification · F3 MED child rows could reference another tenant's parent (existence oracle, cross-tenant cascade) · F4 LOW invite email check skipped NULL/unconfirmed emails · F5 LOW active ruleset retirable via API; unbounded invite expiry | **All fixed** in `20261201040000_security_hardening.sql` (+ `…041000` dropping superseded FKs) with 14 pgTAP regression tests (`security.test.sql`); app-level parent-ownership checks added. Residual: theoretical race when two owners demote each other simultaneously (low). |
| 2026-12-01 | Phase 2 diff (security-engineer subagent; reproduced against local DB) | P2-F1 MED `document_versions.template_id` could reference another tenant's template (existence oracle; could block victim's draft-template deletion) · P2-F2 MED chat Markdown rendered `<img>` → prompt-injected image URL (e.g. via planted CLO text) could exfiltrate conversation content · P2-F3 LOW no DB validation of template definitions; preset `retired_at` on insert · Note: retired template accepted as `createTemplate` base | **All fixed**: `20261201060000_phase2_security.sql` (tenant trigger on versions, FK `on delete set null`, definition shape CHECK, stricter insert policy); Markdown renders images as text only + CSP `img-src`; retired bases rejected. Regression tests: 4 pgTAP (templates.test.sql), 4 unit (markdown.test.ts), 1 e2e (CSP header). |
| 2026-12-01 | Phase 3 diff (security-engineer subagent; reproduced against local DB) | **P3-F1 HIGH** author could get unreviewed content labelled "Approved" by moving `current_version` during review (also found while fixing: documents could be inserted pre-approved) · **P3-F2 HIGH** `knowledge_sources.storage_path` traversal (`…/knowledge/../../<victim>/…`) made the service-role worker ingest another tenant's files · P3-F3 MED reviewers who edited a later version could approve it · P3-F4 MED DOCX zip bomb / pathological PDF could OOM the shared worker · P3-F5 LOW audit under active instead of document institution; unsanitised source titles in prompt framing; duplicate retry jobs | **All fixed** in `20261201080000_phase3_security.sql` + app/worker: DB-owned sequential `current_version`, insert/update guard, `review_document(doc, version, …)` approves the exact existing current version, editors of any version excluded, strict path CHECK + worker `isSafeKnowledgePath`, zip central-directory size cap (50 MB), PDF page cap (500), extraction in a memory-limited (512 MB) worker thread with 90 s timeout, document-institution audit, title sanitising, state-derived job ids. Regressions: 8 pgTAP, 6 unit. |
| 2026-12-01 | Phase 4 diff (security-engineer subagent; reproduced) | **P4-F1 HIGH** tiny XLSX (sparse row 1,048,576 / XFD column) blocked the Next.js event loop (quadratic ExcelJS row/column scan; declared-size zip check bypassable) · P4-F2 MED lecturer could overwrite/blank any session via direct RPC; audit only in the route · P4-F3 MED `import_attainment` accepted NaN / impossible sums / assessed > students · LOW uploaded file name stored (possible personal data) | **All fixed**: bounded XLSX reader (`xlsx-reader.ts`: zlib `maxOutputLength` 20 MB/part, 30 MB total, linear parse, ≤5001 rows, ≤200 columns, early abort); `20261201100000_phase4_security.sql` (replace requires original importer or reviewer roles, audit inside the function, integer/length/type checks, sum–histogram consistency ±0.5/student, assessed ≤ students, CHECK on sums, file name no longer stored and existing names cleared). Regressions: 6 unit, 7 pgTAP. Also hardened: JS-driven forms are `method="post"` and disabled until hydrated (no pre-hydration GET leaking field values into URLs). |
| 2026-12-01 | Phase 5 diff (security-engineer subagent; H-1 reproduced) | **P5-H1 HIGH** personal 2FA enforced only in the app — a stolen password used directly against Supabase (public URL + publishable key) gave an aal1 JWT with full PostgREST access · P5-M1 MED sign-in limiter trusted client-supplied X-Forwarded-For (evasion) and shared an `unknown:<email>` bucket (lock-out) · P5-M2 MED GoTrue per-IP limits see one server IP for all users · L1 last-factor check only on active institution · L2 account layout lacked aal2 check · L3 first enrolment needed only a password · L4 `.env.local` permissions not tightened on existing files · L5 e2e setup could clear rate-limit keys on a non-local Redis | **Fixed**: `20261201120000_phase5_security.sql` (`mfa_satisfied()` inside `is_member`/`has_role`, profiles policies, `create_institution`/`accept_invitation` checks) + `mfaPending()` 401 in every API route; XFF only with `TRUSTED_PROXY_HOPS` (right-hand end), per-email limit always, per-user 2FA limit; local GoTrue limits raised (production item H-11); all-membership check; `requireUser` in account layout; password re-authentication before enrolment (throwaway client); `chmod 600`; localhost guard in global setup. Regressions: 6 pgTAP, 4 unit, 2 e2e. Open: H-10, H-11. Post-review: fixed an event-listener leak in the rate-limit Redis client (one listener per request) with a regression test. |
