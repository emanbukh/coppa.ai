# Database — coursefile.ai

Supabase Postgres 17 · extensions: `pgcrypto`, `vector` (schema `extensions`).
Migrations: `20261201000000_foundation.sql`, `20261201020000_phase1_team_rulesets.sql`,
`20261201030000_mapping_rpc.sql`, `20261201040000_security_hardening.sql`, `20261201041000_drop_superseded_fks.sql`,
`20261201050000_phase2_templates.sql`, `20261201060000_phase2_security.sql`, `20261201070000_phase3_reviews_knowledge.sql`.
Tests: `supabase/tests/database/{rls,phase1,mappings,security,templates,phase3}.test.sql`.

Local ports are shifted to **553xx** (API 55321, DB 55322, Studio 55323, Mailpit 55324) to avoid clashing
with other local Supabase projects.

## Enums
`app_role` (owner, admin, qa_officer, programme_leader, lecturer, viewer) · `record_status` (draft, in_review,
approved, archived) · `ruleset_status` (draft_unverified, verified, retired) · `message_role` · `job_status`.

## Tables
| Table | Purpose | Key constraints |
|---|---|---|
| institutions | Tenant; `active_ruleset_id` → academic_rulesets | `slug` unique, kebab-case |
| profiles | 1:1 with auth.users (trigger `on_auth_user_created`) | |
| memberships | user ↔ institution + role | unique (institution_id, user_id) |
| programmes / programme_outcomes | Programme & PLOs | unique codes per parent |
| courses / course_outcomes | Course & CLOs | unique codes per parent; credits > 0 |
| clo_plo_mappings | CLO ↔ PLO | PK (clo_id, plo_id) |
| academic_rulesets | Versioned rules; `institution_id NULL` = global (baseline seeded) | unique nulls not distinct (institution, key, version); `verified ⇔ verified_at`; immutable once verified/retired (trigger) |
| templates | Versioned structural templates (name, source_reference, definition); 3 global starters seeded | unique nulls not distinct (institution, doc_type, version); immutable once verified/retired (trigger); DB sets verifier |
| documents | Document head; optional `course_id` (same-tenant composite FK) and `template_id` (global or own, trigger-checked) | `current_version` |
| document_versions | Immutable content snapshots (Tiptap JSON) | unique (document_id, version); insert-only |
| conversations / messages | Agent chats (private per user); optional `course_id` (same-tenant composite FK) | `agent_id` check-constrained to the 7 agents |
| knowledge_chunks | Text passages: `source_id` (same-tenant FK, cascade), generated `tsv` (`simple` config, GIN index), optional `vector(1024)` + HNSW for future embeddings | unique (institution, source_path, chunk_index) |
| jobs | Background job tracking | |
| document_reviews | Review history: submitted / withdrawn / approved / changes_requested / comment, with version | same-tenant composite FK; **no write policies** (workflow functions only) |
| knowledge_sources | Uploaded knowledge files (title, mime, size ≤10 MB, storage path, status queued→processing→ready/failed, chunk_count) | storage path must be `<institution>/knowledge/…` (CHECK); `unique (id, institution_id)` |
| course_offerings | One import per course + session (students count, source file name, importer) | unique (course, session); same-tenant FK |
| clo_results | Per-CLO aggregates: assessed, score_sum, `histogram int[101]` — **no student data** | PK (offering, clo); same-tenant FKs |
| invitations | Pending/accepted invites; stores **sha256 of the token only** | lower-case email; one pending invite per (institution, email); 14-day expiry |
| audit_logs | Append-only audit trail | identity PK |

## Functions
| Function | Security | Purpose |
|---|---|---|
| `is_member(uuid)` | definer, `search_path=''` | RLS helper |
| `has_role(uuid, app_role[])` | definer | RLS helper |
| `create_institution(name, slug)` | definer | Atomically create institution + owner membership |
| `handle_new_user()` | definer trigger | Create profile |
| `touch_updated_at()` | trigger | Maintain `updated_at` |
| `try_uuid(text)` | immutable | Safe cast used by storage policies (malformed paths ⇒ deny, not error) |
| `prevent_last_owner_removal()` | definer trigger | Blocks deleting/demoting an institution's last owner |
| `accept_invitation(token)` | definer | Hashes token, checks expiry/unused/**email match**, creates membership |
| `guard_ruleset_update()` | trigger | Immutability of verified/retired rulesets; DB sets `verified_by/at`, `retired_at` |
| `verify_ruleset(id)` | definer | QA/admin/owner verify a draft institution ruleset |
| `set_active_ruleset(inst, id)` | definer | QA/admin/owner choose a non-retired ruleset visible to the institution |
| `replace_course_mappings(course, pairs)` | **invoker** (RLS applies) | Atomically replaces a course's CLO–PLO matrix; ignores pairs outside the course/programme |
| `guard_document_workflow()` | trigger | Status/approval columns change only inside workflow functions |
| `can_edit_document(doc)` | definer | Same rule as the documents update policy |
| `submit_document` / `withdraw_document` / `review_document` / `comment_document` | definer | Review workflow; separation of duties; writes `document_reviews` |
| `document_version_workflow()` | definer trigger | Locks documents in review; approved → draft on new version |
| `search_knowledge(inst, query, limit)` | **invoker** | FTS over ready sources of one institution (RLS applies) |
| `import_attainment(course, session, students, file, results)` | definer | Lecturer+ of the course's institution; validates CLOs & histograms; replaces the session atomically |

## RLS summary
| Table | Select | Insert/Update/Delete |
|---|---|---|
| institutions | members | update: owner/admin; insert only via `create_institution` |
| memberships | members | owner (any role); admin (non-owner roles) |
| profiles | self + co-members | update self |
| programmes, courses, outcomes, mappings | members | owner/admin/programme_leader |
| rulesets | global rows: all authenticated; institution rows: members | insert: draft only, `created_by = self`; update: owner/admin/QA (trigger-guarded); delete: drafts only |
| templates | global rows: all authenticated; institution rows: members | insert: draft only as self; update: owner/admin/QA, institution rows only (trigger-guarded); delete: drafts only |
| invitations | owner/admin | insert: owner (any role) / admin (non-owner); delete: owner/admin; accept via RPC only |
| documents | members | insert: lecturer+ as self; update: author (lecturer+) or programme_leader+; delete: owner/admin |
| document_versions | members | insert only (lecturer+, as self, document in same institution) |
| conversations, messages | owner user only | owner user only |
| knowledge_chunks | members | owner/admin/qa_officer |
| jobs | members | insert as self |
| audit_logs | owner/admin/qa_officer | insert as self (member); no update/delete |
| document_reviews | members | none (workflow functions only) |
| course_offerings / clo_results | members | write via `import_attainment` only; delete offering: owner/admin/QA/programme leader |
| knowledge_sources | members | insert: owner/admin/QA as self, status `queued`; delete: owner/admin/QA; update: worker (service role) only |
| storage `documents` bucket | members (first path segment) | insert: lecturer+; delete: owner/admin/QA under `<inst>/knowledge/` |

## Verified by tests (51 pgTAP assertions)
Phase 1 adds: invite create/role limits/duplicates, invite hidden from QA, wrong-email/unknown/expired/reused
tokens rejected, admin cannot promote to owner, viewer cannot change roles, last owner cannot leave or demote,
baseline seeded, draft-only insert, DB-recorded verifier, verified immutability & non-deletion, active-ruleset
permissions, malformed storage path denied cleanly, mapping RPC scoping/RLS/cross-tenant.

Phase 0:
Profile trigger · institution creation & owner role · single-tenant visibility · cross-tenant document insert
denied · self-join to another institution denied · cross-tenant read denied (documents, profiles) · viewer
read-only · audit log hidden from viewers · conversations private within an institution · ruleset
verification constraint.

## Workflow
1. New migration file `supabase/migrations/<timestamp>_<name>.sql` (never edit applied ones).
2. `pnpm db:reset` (local only) → `pnpm db:types` → add pgTAP tests → `pnpm test:db`.
