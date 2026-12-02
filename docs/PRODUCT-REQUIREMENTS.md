# Product Requirements — coursefile.ai

**Tagline:** AI Academic Compliance System · **Status:** Phase 0 (Foundation) complete — see PROGRESS.md

## 1. Problem
Academic staff spend substantial time producing and re-checking curriculum and quality-assurance documents
(course information/Table 4, lesson plans, course outlines, CLO–PLO matrices, assessment plans, teaching &
learning activity plans, CQI reports). Inconsistencies between these documents are a common cause of
accreditation findings. Generic AI chatbots help with drafting but invent requirements and have no tenant
isolation, versioning or audit trail.

## 2. Users & roles
| Persona | Role in app | Primary jobs |
|---|---|---|
| Lecturer | `lecturer` | Draft course documents with agent help; export for submission |
| Programme leader | `programme_leader` | Maintain programmes, courses, PLOs; approve course documents |
| QA officer | `qa_officer` | Verify rulesets/templates; review documents; CQI analysis; read audit log |
| Institution admin | `admin` | Manage members, settings |
| Institution owner | `owner` | All of the above + ownership transfer |
| Observer | `viewer` | Read-only access |

## 3. Goals
- G1 Reduce drafting time for core academic documents.
- G2 Increase internal consistency (CLO ↔ PLO ↔ assessment ↔ activities ↔ SLT).
- G3 Never present unverified requirements as authoritative (rule #7).
- G4 Institution-grade security: tenant isolation, RBAC, audit log, data residency-ready.

## 4. Functional requirements
| ID | Requirement | Phase | Status |
|---|---|---|---|
| FR-01 | Email/password sign-up, sign-in, sign-out (Supabase Auth) | 0 | ✅ Done |
| FR-02 | Create institution; creator becomes owner; switch active institution | 0 | ✅ Done |
| FR-03 | Seven runtime agents with chat; JARVIS routes to specialists | 0 | ✅ Done (keyword router; LLM planner in Phase 2) |
| FR-04 | Streaming agent responses persisted per conversation, private per user | 0 | ✅ Done |
| FR-05 | Documents: create, rich-text edit (Tiptap), immutable versions | 0 | ✅ Done |
| FR-06 | Export DOCX / XLSX (direct download and background job) | 0 | ✅ Done |
| FR-07 | Audit log of create/save/export/AI actions | 0 | ✅ Done (no UI yet) |
| FR-08 | Programme/course/PLO/CLO management UI | 1 | Planned |
| FR-09 | Member invitations and role management UI | 1 | Planned |
| FR-10 | Versioned ruleset & template management with QA verification workflow | 1 | Planned |
| FR-11 | Structured document templates (Table 4, assessment plan, …) with validators shown inline | 2 | Planned |
| FR-12 | Agents write structured drafts directly into documents (tool use / structured outputs) | 2 | Planned |
| FR-13 | Knowledge base upload (PDF/DOCX) with RAG retrieval | 3 | Planned — blocked on embedding provider (ADR-007) |
| FR-14 | Review & approval workflow (draft → in_review → approved) | 3 | Planned |
| FR-15 | CQI analytics from attainment data | 4 | Planned |
| FR-16 | Bahasa Melayu UI locale | 4 | Planned |

## 5. Non-functional requirements
- NFR-01 Security: RLS on every tenant table, verified by pgTAP tests; OWASP ASVS L2 target.
- NFR-02 Accessibility: WCAG 2.2 AA.
- NFR-03 Performance: first token from agents < 5 s p50 (provider dependent); page TTFB < 500 ms p75.
- NFR-04 Reliability: background jobs retried (3 attempts, exponential backoff).
- NFR-05 Maintainability: strict TypeScript, Zod at every boundary, documented ADRs.
- NFR-06 Responsiveness: usable at 375 px width without horizontal scrolling.

## 6. Out of scope (for now)
Student-facing features, LMS integration, billing (planned after Phase 3), mobile apps.

## 7. Open questions (need product/SME input)
- Q1 Definition of **GSU** as used by target institutions (see ACADEMIC-RULES.md).
- Q2 Exact Table 4 field list and the authoritative template version per regulator.
- Q3 Which regulator rule sets to support first and who at the customer verifies them.
- Q4 Data residency requirements (e.g. hosting region for Supabase and the AI provider).
