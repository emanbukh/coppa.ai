# Deployment — coursefile.ai

> **Production deployment requires explicit human approval** (permanent rule #14). Nothing in this repo deploys
> automatically.

## Local development (localhost)
```bash
pnpm install
pnpm setup:local    # checks Docker, starts Supabase + Redis, writes/updates .env.local (keeps your own keys)
pnpm db:seed        # optional demo institution/users/data; refuses to run against non-local Supabase
pnpm dev:all        # Next.js dev server (http://localhost:3000) + worker, prefixed output, Ctrl+C stops both
```
| Thing | Where |
|---|---|
| App | http://localhost:3000 |
| Supabase Studio | http://127.0.0.1:55323 |
| Mailpit (auth emails) | http://127.0.0.1:55324 |
| Demo logins (after seed) | owner@ / qa@ / leader@ / lecturer@demo.local · password `coursefile-demo-2026` |
| Deep health | `curl 'http://localhost:3000/api/health?deep=1'` (open in dev; needs `HEALTH_CHECK_TOKEN` in production) |
| Backups | `pnpm db:backup` → `./backups/schema-*.sql`, `data-*.sql` (git-ignored; may contain personal data) |
| Reset demo | `pnpm db:seed --reset` · full local reset: `pnpm db:reset` (destroys local data) |

Local auth has email confirmation disabled (`supabase/config.toml`), so sign-up logs you in directly. TOTP 2FA is
enabled locally. Add `ANTHROPIC_API_KEY` to `.env.local` for live agents.

### Troubleshooting
- *Docker is not running* → start Docker Desktop or `colima start`.
- *Port 54322/55322 in use* → another Supabase project is running; this repo uses 553xx (ADR-011).
- *Agents say "not configured"* → add `ANTHROPIC_API_KEY` and restart `pnpm dev:all`.
- *Uploads stay "queued"* → the worker is not running (`pnpm dev:all` starts it) or Redis is down (`pnpm setup:local`).
- *"Too many attempts"* → rate limits (SECURITY.md); counters expire, or flush `rl:*` keys in local Redis.

## Environments
| Env | Web | Worker | DB | Notes |
|---|---|---|---|---|
| local | `pnpm dev` | `pnpm worker` | Supabase CLI | |
| preview | Vercel preview or container | container | Supabase branch/project (staging) | Planned |
| production | Vercel or container platform | container (long-running) | Supabase project (region per Q4) | Requires approval |

The worker is a long-running process, so it must run on a container host (Fly.io, Railway, ECS, Cloud Run
with min instances, or Coolify), not on serverless functions.

## Containers
```bash
docker build --target web \
  --build-arg NEXT_PUBLIC_SUPABASE_URL=... --build-arg NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=... \
  --build-arg NEXT_PUBLIC_APP_URL=https://app.example -t coursefile-web .
docker build --target worker -t coursefile-worker .
docker-compose --profile app up -d     # local full stack (web + worker + redis), reads .env.local
```
`NEXT_PUBLIC_*` values are inlined at build time; server secrets are runtime env only.

## Production configuration notes (Phase 5)
- Put the app behind a proxy that sets `X-Forwarded-For` (rate limiting keys on client address).
- Set `HEALTH_CHECK_TOKEN`; probe `GET /api/health?deep=1` with `Authorization: Bearer <token>` for readiness.
- `NEXT_PUBLIC_APP_URL` must be https in production (CSP then adds `upgrade-insecure-requests`).
- Enable TOTP MFA in the hosted Supabase project; owners can require 2FA for owners/admins per institution.
- Logs are one-line JSON (`src/lib/log.ts`); ship stdout/stderr of web and worker to your log platform.

## Production runbook (draft)
1. Create Supabase project in the approved region; enable email confirmations; configure SMTP; set Site URL
   and redirect URLs (`https://<host>/auth/callback`).
2. `supabase link --project-ref <ref>` → `supabase db push` (**human approval**).
3. Set secrets on the host: `SUPABASE_SECRET_KEY`, `ANTHROPIC_API_KEY`, `REDIS_URL` (managed Redis with TLS).
4. Deploy web; verify `GET /api/health` → `supabaseConfigured: true, aiConfigured: true`.
5. Deploy worker; verify a background export completes.
6. Smoke test: sign up, onboard, create & export a document, chat with JARVIS.
7. Enable backups/PITR, log drains, uptime monitoring on `/api/health`.

## CI
`.github/workflows/ci.yml`: lint → typecheck → unit; then Supabase start → pgTAP → Playwright (with worker).
