# coursefile.ai — AI Academic Compliance System

Multi-agent AI workspace for lecturers, programme leaders and quality assurance teams: Table 4, lesson plans,
CLO/PLO analysis, assessment plans, teaching & learning activities and CQI — with tenant isolation, versioned
documents, cited academic rulesets, review workflow, knowledge base, attainment analytics and Word/Excel export.

## Run it on your machine
Prerequisites: Node 22+, pnpm, Docker (Docker Desktop or colima), Supabase CLI.

```bash
pnpm install
pnpm setup:local      # starts local Supabase (ports 553xx) + Redis, writes .env.local
pnpm db:seed          # optional demo data (prints demo logins; password coursefile-demo-2026)
pnpm dev:all          # http://localhost:3000 + background worker
```
Add `ANTHROPIC_API_KEY=...` to `.env.local` to enable live agent replies (without it, agents say they are not
configured). Supabase Studio: http://127.0.0.1:55323 · local emails: http://127.0.0.1:55324.

Other useful commands: `pnpm db:seed --reset`, `pnpm db:backup` (to `./backups/`, git-ignored),
`curl 'localhost:3000/api/health?deep=1'` (dependency check), `pnpm load:test`.

## Verify
```bash
pnpm verify          # lint + typecheck + unit tests
pnpm test:db         # database security tests (pgTAP)
E2E_WORKER=1 pnpm test:e2e   # end-to-end incl. accessibility & CSP (run `pnpm worker` alongside)
```

## Documentation
Start with [docs/BLUEPRINT.md](docs/BLUEPRINT.md). Contributor/agent rules: [CLAUDE.md](CLAUDE.md).
Status and blockers: [docs/PROGRESS.md](docs/PROGRESS.md). Local and production runbooks: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
