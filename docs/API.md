# API — coursefile.ai

All endpoints use the Supabase session cookie. Errors: `{ "error": { "code": string, "message": string } }`.

## GET `/api/health`
Public. `200 { status: "ok", service, checks: { supabaseConfigured, aiConfigured }, time }`.

## POST `/api/agents/:agentId/chat`
Stream a reply from a runtime agent. `agentId ∈ jarvis|jebat|kasturi|lekir|bendahara|lekiu|tuah`.
- Body: `{ message: string (1–8000), conversationId?: uuid, courseId?: uuid }` — `courseId` applies when starting a
  conversation (must belong to the active institution; 404 course_not_found otherwise) and is stored on it.
- 200: `text/plain` stream. Headers: `X-Conversation-Id`, `X-Agent-Id` (responding agent — may differ from
  `:agentId` when JARVIS delegates), `X-Agent-Name`, `X-Sources` (base64url JSON `[{label, sourceId, title}]` of
  knowledge-base passages given to the agent).
- Errors: 400 invalid_request · 401 unauthenticated · 403 no_institution / forbidden (role lacks `agents.use`) ·
  404 unknown_agent / conversation_not_found · 503 ai_unavailable (no `ANTHROPIC_API_KEY`).
- Side effects: creates conversation if absent; stores user + assistant messages (metadata: model, tokens,
  stop reason, routing); writes `agent.chat` audit entry. Refusals append a notice to the stream.

## GET `/api/documents/:documentId/export?format=docx|xlsx[&version=n]`
Synchronous download of a document version (default: current). 401/403/404 as above.
Audit: `document.export`.

## POST `/api/documents/:documentId/export`
Body `{ format: "docx" | "xlsx" }`. Creates a `jobs` row and enqueues a BullMQ job.
- 202 `{ jobId, status: "queued" }` · 503 queue_unavailable (Redis down).

## POST `/api/documents/:documentId/draft`
Body `{ instructions?: string (≤4000) }`. Requires `agents.use` and edit rights on the document.
200 `{ agent, baseVersion, content (Tiptap JSON), toVerify: string[] }` — preview only, nothing saved.
Errors: 401/403/404 · 413 document_too_large (>60k chars) · 502 draft_refusal / draft_truncated /
draft_invalid_output · 503 ai_unavailable.

## POST `/api/knowledge`
Multipart `file` (PDF, DOCX, TXT, MD; ≤10 MB; type detected from content, not the browser MIME), optional
`title`. Requires `knowledge.manage` (owner/admin/QA). 202 `{ id, status: "queued", warning? }` — `warning`
when the file is stored but processing could not be queued (use Retry on the Knowledge page).
Errors: 401 · 403 · 400 · 413 too_large · 415 unsupported_type · 500 upload_failed / create_failed.

## GET `/api/courses/:courseId/attainment/template`
Course-specific XLSX template (Scores sheet: `Student (optional label — not stored)`, `CLO1…`; Instructions sheet).
409 no_clos when the course has no CLOs.

## POST `/api/courses/:courseId/attainment`
Multipart `file` (.xlsx ≤2 MB, ≤30 MB uncompressed, ≤5000 rows) and `session` (2–40 chars). Requires lecturer+.
Aggregates in memory → RPC `import_attainment` (replaces the same session). 201 `{ offeringId, students, warnings }`;
422 `invalid_sheet` with `details[]` (row/column-specific messages); 413/415 for size/type.

## GET `/api/jobs/:jobId`
`200 { id, type, status: queued|running|succeeded|failed, error, downloadUrl (signed, 5 min) | null, updatedAt }`.

## GET `/auth/callback?code=…&next=/path`
Exchanges the auth code for a session; `next` must be a same-origin relative path.

## GET `/invite/:token`
Invitation landing page. Signed-out users are offered sign-in/sign-up with `next` back to the invite; signed-in
users accept via the `acceptInvitation` action (email must match the invitation).

## Server actions (`src/lib/actions/`)
All Phase 1 actions return `{ ok: true, message? } | { ok: false, error }`, check permissions via
`actionContext(permission)` and scope every query to the active institution.
| Action | Input | Behaviour |
|---|---|---|
| `signIn` | email, password, next | Redirect to `next` (same-origin only) |
| `signUp` | fullName, email, password | Session ⇒ onboarding; else "check your email" |
| `signOut` | — | Redirect to /login |
| `createInstitution` | name, slug | RPC `create_institution`; sets active cookie |
| `switchInstitution` | institutionId | Validates membership; sets cookie |
| `createDocument` | title, docType, templateId?, courseId? | Requires `documents.create`; v1 = template skeleton (CLO tables pre-filled from the course) or blank |
| `saveDocumentVersion` | documentId, baseVersion, content | Optimistic concurrency; new immutable version |
| `createProgramme` / `deleteProgramme` | code, name, level / id | `academic_structure.write` |
| `createPlo` / `updatePlo` / `deletePlo` | programmeId, code (`PLOn`), statement, domain | `academic_structure.write` |
| `createCourse` / `deleteCourse` | code, name, credits, programmeId | `academic_structure.write` |
| `createClo` / `updateClo` / `deleteClo` | courseId, code (`CLOn`), statement, taxonomyLevel | `academic_structure.write` |
| `saveMappings` | courseId, map[] = `cloId:ploId` | RPC `replace_course_mappings` (atomic) |
| `createInvitation` | email, role | `members.manage`; returns one-time link |
| `revokeInvitation` | id | `members.manage` |
| `changeMemberRole` / `removeMember` | membershipId, role | `members.manage`; owner-only for owners; last owner protected in DB |
| `acceptInvitation` | token | Signed-in user; sets active institution |
| `createRuleset` | baseRulesetId, key, version, sourceReference, parameters | `rulesets.manage`; draft only |
| `verifyRuleset` / `retireRuleset` / `deleteDraftRuleset` / `setActiveRuleset` | id | `rulesets.manage` |
| `createTemplate` | baseTemplateId, name, version, sourceReference, `s.<i>.heading/guidance`, `s.<i>.c.<j>` | `templates.manage`; structure copied from base, labels from form |
| `verifyTemplate` / `retireTemplate` / `deleteDraftTemplate` | id | `templates.manage` |
| `submitForReview` / `withdrawFromReview` | documentId, comment? | RPC `submit_document` / `withdraw_document` (edit rights) |
| `approveDocument` / `requestChanges` | documentId, comment (required for changes) | RPC `review_document`; reviewer roles; not author/submitter |
| `addReviewComment` | documentId, comment | RPC `comment_document`; any member |
| `deleteKnowledgeSource` / `retryKnowledgeSource` | id | `knowledge.manage` |
| `createCqiReport` | offeringId | `documents.create`; QA-review document pre-filled with attainment facts |
| `deleteOffering` | offeringId | `documents.approve` roles |
| `setLocale` | locale (`en`/`ms`) | Sets `coursefile_locale` cookie |
