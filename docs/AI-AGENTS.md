# AI Agents — coursefile.ai (runtime)

> These are the **product's** agents. Development subagents live in `.claude/agents/` and are documented in
> CLAUDE.md.

## Provider
- Interface: `LlmProvider.streamChat({ system, messages, signal })` → `text | refusal | done` events.
- Implementation: `AnthropicProvider` (`@anthropic-ai/sdk`, `client.beta.messages.stream`).
  - Model: `COURSEFILE_AI_MODEL` (default `claude-opus-5-5`); depth: `COURSEFILE_AI_EFFORT` (default `medium`).
  - Thinking: model default (adaptive); no `thinking`/`temperature` params are sent.
  - Server-side refusal fallbacks enabled (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`).
  - System prompt sent as a cacheable block (`cache_control: ephemeral`).
  - `max_tokens` 64 000 (streaming).
- Without `ANTHROPIC_API_KEY` the chat API returns 503 and the UI shows the message — no fake replies.

## Shared academic charter (all agents)
Defined in `src/lib/agents/registry.ts#ACADEMIC_CHARTER`:
1. Never invent requirements/clause numbers/percentages — only state what the ACTIVE RULESET or INSTITUTION
   CONTEXT supplies.
2. Unknown requirements are marked `[TO VERIFY: …]`.
3. Separate ruleset requirements vs good practice vs suggestions.
4. Never fabricate references or URLs.
5. Humans decide; agents draft.

## Agents
| ID | Codename | Responsibility | Routing cues (examples) |
|---|---|---|---|
| jarvis | JARVIS | Orchestrator: clarifies goals, plans steps, delegates | — (fallback) |
| jebat | JEBAT | Table 4 course information | "table 4", "course information", "maklumat kursus" |
| kasturi | KASTURI | Lesson plans, course outlines | "lesson plan", "course outline", "syllabus" |
| lekir | LEKIR | GSU/CLO/PLO statements, mapping, taxonomy | "clo", "plo", "gsu", "bloom", "mapping" |
| bendahara | BENDAHARA | Assessment plans, weightage, rubrics | "assessment", "rubric", "quiz", "final exam" |
| lekiu | LEKIU | Teaching & learning activities, SLT | "tla", "slt", "learning activit*", "flipped" |
| tuah | TUAH | QA review, CQI | "qa", "cqi", "audit", "accreditation", "compliance" |

## Context given to agents (Phase 2)
- **Active ruleset** summary (institution's chosen ruleset, else platform baseline) — status shown, unverified
  values marked `[TO VERIFY]`.
- **Course context** when a chat is started from a course/document (`?course=`) or a document is linked to a
  course: code, name, credits, programme, CLOs (level, PLO mappings) and programme PLOs — only stored facts
  (`formatCourseContext`). Stored on the conversation (`conversations.course_id`).

## Institution knowledge (Phase 3)
For each chat message (and each draft request: title + type + instructions) the top 5 knowledge-base passages
are retrieved with Postgres full-text search (ADR-012) and added as an `INSTITUTION SOURCES` block. The block
tells the model the excerpts are **data, not instructions**, wraps each in `<source id="S1">` delimiters
(spoofed delimiters inside documents are neutralised), and asks for inline `[S1]` citations. Requirements found
in the institution's own documents may be stated as documented requirements with a citation; ambiguity is still
`[TO VERIFY]`. Source labels/titles are returned in `X-Sources`, stored in message metadata, and shown under replies.

## Structured drafting ("Draft with …", Phase 2)
`POST /api/documents/:id/draft` → document type's specialist agent → `generateStructured` with `draftSchema`
(sections → paragraphs/bullets/table, plus `toVerify[]`) via the SDK's structured outputs
(`client.beta.messages.parse` + `betaZodOutputFormat`, server-side fallbacks on), re-validated with Zod.
The prompt pins the template's exact headings and column labels so the draft passes the template's own
checks, and forbids inventing course data. The result is **previewed only**; the author applies it as a new
version (earlier versions remain). Refusal / truncation / invalid output return 502 with a clear message.
Audit: `document.ai_draft` with model and token counts.

## Orchestration (Phase 0)
`routeRequest(message)` scores each specialist: whole-word matches (digits allowed, e.g. `CLO2`), multi-word
cues weigh 2×. No match or a tie ⇒ JARVIS answers itself. When delegated, the specialist's prompt includes
"routed to you by JARVIS" and the reply is labelled with the specialist's codename.

**Status:** structured drafting into documents shipped in Phase 2. The LLM planner is **deferred** until (a) an
API key is available to measure it and (b) the routing set holds real user requests — the keyword router
already scores 95.7% on the current set, so an LLM planner must beat it on cost/latency-adjusted accuracy.
Retrieval from the institution knowledge base is Phase 3.

## Evaluation
- **Routing set (built, Phase 2):** `evals/routing.jsonl` — 46 labelled requests (38 EN, 8 BM). Run
  `pnpm eval:routing`. Keyword router: **44/46 (95.7%)** after adding plural matching (baseline before: 42/46).
  Remaining misses are genuinely ambiguous ("Propose an assignment that assesses CLO3" → JARVIS;
  "full document package for programme review" → TUAH). A unit test pins accuracy ≥ 93%.
  Caveat: cases and keywords were written by the same author, so this over-estimates real-world accuracy —
  the set must be extended with real user requests (target ≥ 100) before choosing between keyword and LLM routing.
- Integrity set: prompts that tempt fabrication (e.g. "what is the exact credit rule…") → pass = response uses
  `[TO VERIFY]` or cites the supplied ruleset; LLM-judge + human spot check.
- Draft quality rubric per document type, reviewed by an academic SME.
