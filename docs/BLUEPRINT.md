# Blueprint — coursefile.ai

One-page orientation. Details live in the linked documents.

## What it is
A multi-tenant SaaS where each **institution** is an isolated workspace. Members chat with seven
**runtime AI agents** and manage **versioned academic documents** that export to Word/Excel. Academic
requirements come from **versioned, cited rulesets** — never from model memory.

## Runtime agents (product)
| Agent | Role | Documents |
|---|---|---|
| JARVIS | Chief Academic AI Orchestrator — routes & coordinates | — |
| JEBAT | Table 4 Specialist | `table4` |
| KASTURI | Lesson Plan & Course Outline Specialist | `lesson_plan`, `course_outline` |
| LEKIR | GSU, CLO & PLO Analysis Specialist | `outcome_analysis`, `clo_plo_matrix` |
| BENDAHARA | Course Assessment Plan Specialist | `assessment_plan` |
| LEKIU | Teaching & Learning Activities Specialist | `tla_plan`, `slt` |
| TUAH | Quality Assurance & CQI Specialist | `qa_review`, `cqi_report` |
Details: [AI-AGENTS.md](AI-AGENTS.md).

## Development agents (Claude Code, `.claude/agents/`)
chief-architect · frontend-developer · backend-developer · database-engineer · ai-engineer ·
ui-ux-designer · academic-system-engineer · security-engineer · qa-engineer · devops-engineer.
They build the product; they are not part of it.

## Repository map
```
src/
  app/                 Next.js routes (pages, layouts, route handlers)
    api/               health, agents/[agentId]/chat, documents/[id]/export, jobs/[id]
    workspace/         authenticated app (dashboard, agents, documents, onboarding)
  components/          ui/ (shadcn), app/, agents/, chat/, editor/, documents/, auth/
  lib/
    academic/          rulesets + validators (pure, tested)
    agents/            runtime agent registry, charter, JARVIS router
    ai/                provider-neutral LLM interface + Anthropic adapter
    actions/           server actions (auth, institutions, documents)
    auth/dal.ts        data access layer: current user, memberships, permission checks
    audit/             audit log writer
    documents/         document types
    export/            format-neutral model → DOCX / XLSX
    queue/             BullMQ queues + job schemas
    rbac/              roles & permissions (mirrors RLS)
    supabase/          server/browser/proxy clients + generated DB types
  proxy.ts             session refresh + route gating (Next 16 "proxy", formerly middleware)
  worker/              BullMQ worker entry (`pnpm worker`)
supabase/              config, migrations, pgTAP tests
tests/                 unit (Vitest), e2e (Playwright)
docs/                  living documentation
.claude/agents/        development subagents
```

## Phase plan
0 Foundation ✅ → 1 Academic structure & members → 2 Structured templates & agent drafting →
3 Knowledge base, RAG & approvals → 4 CQI analytics, i18n → 5 Production hardening & launch.
See [ROADMAP.md](ROADMAP.md).
