# Roadmap — coursefile.ai

Each phase ends with: `pnpm verify` + `pnpm test:db` + `pnpm test:e2e` green, docs updated, commit.

## Phase 0 — Foundation ✅ (2026-12-01)
Scaffold, governance docs, dev subagents, schema + RLS, auth, institutions, 7 agents with streaming chat and
JARVIS routing, documents with versions, Tiptap editor, DOCX/XLSX export (sync + queued), worker, CI, Docker.

## Phase 1 — Academic structure & team ✅ (2026-12-01)
Curriculum CRUD + CLO–PLO matrix, live validation panels, invitations (link-based) & role management, ruleset
draft/verify/activate workflow feeding validators and agents, audit log viewer, security hardening (F1–F5).

## Phase 1.5 — Carry-overs (small)
- Email delivery of invitations (SMTP provider decision), dedicated owner-transfer flow, more role-specific e2e.

## Phase 2 — Structured templates & agent drafting ✅ (2026-12-01)
Templates + workflow, templated/course-linked documents, purpose-driven document checks, course-aware agents,
structured AI drafting (preview → apply), Markdown chat, routing eval. Deferred: LLM planner (needs API key +
real routing data), Table 4 template (needs SME). Original plan items below for reference.
- Versioned templates for each document type (needs SME inputs listed in ACADEMIC-RULES.md).
- Agents produce structured drafts via structured outputs/tool use and insert them into documents
  (with diff/accept UI).
- LLM-based JARVIS planner for multi-step requests; routing & integrity eval sets (AI-AGENTS.md).
- Markdown rendering in chat; document context attachment to conversations.

## Phase 3 — Knowledge base, RAG & approvals ✅ (2026-12-01)
Shipped: DB-enforced review workflow; knowledge base on Postgres FTS with cited retrieval in chat and drafting.
Deferred: embeddings/hybrid retrieval (needs provider approval, ADR-007/012), OCR, malware scanning.
Original plan:
- Upload institution documents to Storage; text extraction; chunking; embeddings (provider per ADR-007);
  pgvector retrieval with citations in agent answers.
- Review/approval workflow (draft → in_review → approved) with comments.
- Prompt-injection hardening for retrieved content.

## Phase 4 — CQI analytics & polish ✅ (2026-12-01)
Shipped: attainment import/analytics/CQI reports, BM shell, theme toggle, reduced motion, axe gate.
Deferred: programme-level PLO aggregation (SME method), full BM coverage, institution result layouts.
Original plan:
- Attainment data import (XLSX), CLO/PLO attainment dashboards, CQI report generation (TUAH).
- Bahasa Melayu locale, dark-mode toggle, reduced-motion, axe accessibility CI.

## Phase 5 — Production hardening (local) ✅ (2026-12-01)
Shipped: local tooling, rate limiting, nonce CSP, TOTP 2FA (DB-enforced), structured logs, deep health, load script,
CI audit. Remaining for launch (needs decisions/approval): hosting + region, SMTP, monitoring/tracing, backups/PITR
on hosted Supabase, billing, DPA, authenticated load tests, production deploy.

## Phase 6 — Launch (next; requires human decisions)
Original Phase 5 plan:
- Rate limiting, CSP, MFA for admins, observability (tracing, error reporting), backups/PITR, load tests,
  billing/plans, DPA & data-residency confirmation, security review sign-off. Production deploy with approval.
