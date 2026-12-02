# WhatsApp-JARVIS Conversational Bridge — Design Spec

**Date:** 2026-12-02
**Status:** Draft

---

## Goal

Enable lecturers to have conversational back-and-forth with JARVIS (and specialist agents) via WhatsApp, using Evolution API as the WhatsApp gateway. Messages arrive via webhook, get processed through the existing agent orchestration system, and responses are sent back via WhatsApp.

---

## Architecture

```
WhatsApp User
    │
    ▼ (sends message)
Evolution API (self-hosted, Baileys)
    │ POST webhook
    ▼
coursefile.ai: POST /api/whatsapp/webhook
    │ validate signature → enqueue BullMQ job → return 200
    ▼
Redis (coursefile-whatsapp queue)
    │
    ▼
Worker: whatsapp consumer
    │ 1. Lookup/create whatsapp_contacts row
    │ 2. Lookup/create conversation (via service client)
    │ 3. Load history from messages table
    │ 4. Route through JARVIS (routeRequest)
    │ 5. Build system prompt (buildSystemPrompt)
    │ 6. Call LLM (non-streaming, collect full response)
    │ 7. Store user + assistant messages
    │ 8. Send response back via Evolution API REST
    ▼
Evolution API → WhatsApp User receives reply
```

---

## Key Design Decisions

### 1. Async processing via BullMQ (not inline)

The webhook must return 200 within seconds. LLM calls take 5-30s. Solution: enqueue immediately, process in the worker. This matches the existing export/knowledge pattern.

### 2. WhatsApp contacts are NOT Supabase auth users

The existing `conversations` table requires `user_id` (FK to `auth.users`). WhatsApp users don't have Supabase accounts. Solution: a new `whatsapp_contacts` table that maps phone numbers to an optional `user_id` and a required `institution_id`. A new `whatsapp_conversations` table links a WhatsApp contact to a conversation thread without requiring auth.

### 3. Non-streaming LLM calls

WhatsApp doesn't support streaming. The worker collects the full response, then sends it as a WhatsApp text message. For long responses (>4096 chars, WhatsApp limit), split into multiple messages.

### 4. Institution resolution

When a WhatsApp message arrives, we need to know which institution it belongs to. Options:
- **Single-institution mode** (chosen): configure one default institution ID in env. This is the MVP — coursefile.ai serves one institution initially.
- Future: multi-institution routing via phone number prefix, keyword, or onboarding flow.

### 5. Reuse existing agent infrastructure

No new agent code. The worker calls:
- `routeRequest(message)` from `src/lib/agents/router.ts`
- `buildSystemPrompt(agentId, context)` from `src/lib/agents/registry.ts`
- `getLlmProvider().streamChat()` (collected, not streamed) from `src/lib/ai`
- `loadActiveRuleset()`, `retrieveSources()` for context

---

## New Database Objects

### Table: `whatsapp_contacts`

```sql
create table public.whatsapp_contacts (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  phone text not null,              -- E.164 format, e.g. "60123456789"
  display_name text,                -- from WhatsApp profile
  user_id uuid references auth.users (id) on delete set null,  -- optional link
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institution_id, phone)
);
```

### Table: `whatsapp_conversations`

```sql
create table public.whatsapp_conversations (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions (id) on delete cascade,
  contact_id uuid not null references public.whatsapp_contacts (id) on delete cascade,
  agent_id text not null default 'jarvis',
  title text not null default 'WhatsApp conversation',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
```

### Table: `whatsapp_messages`

```sql
create table public.whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.whatsapp_conversations (id) on delete cascade,
  institution_id uuid not null references public.institutions (id) on delete cascade,
  role public.message_role not null,  -- 'user' or 'assistant'
  agent_id text,                       -- which agent replied
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
```

RLS: service-role only (worker accesses these tables). No browser-facing queries needed for MVP.

---

## New Files

| File | Purpose |
|---|---|
| `src/lib/whatsapp/evolution.ts` | Evolution API client: send text, send document, validate webhook signature |
| `src/lib/whatsapp/handler.ts` | Core logic: resolve contact, resolve conversation, call JARVIS, send reply |
| `src/app/api/whatsapp/webhook/route.ts` | POST webhook endpoint: validate, enqueue, return 200 |
| `src/worker/whatsapp.ts` | BullMQ consumer for `coursefile-whatsapp` queue |
| `src/lib/queue/jobs.ts` | Add `whatsapp` queue name + job schema |
| `src/lib/queue/queues.ts` | Add `enqueueWhatsApp()` |
| `src/worker/index.ts` | Register whatsapp worker |
| `src/lib/env.ts` | Add Evolution API env vars |
| `supabase/migrations/20261202000000_whatsapp.sql` | Tables + RLS + indexes |

---

## New Environment Variables

```env
# Evolution API (WhatsApp gateway)
EVOLUTION_API_URL=          # e.g. https://evolution.example.com
EVOLUTION_API_KEY=          # API key for auth
EVOLUTION_INSTANCE=         # Instance name
WHATSAPP_WEBHOOK_SECRET=    # HMAC secret for webhook validation (optional, depends on Evolution API config)
WHATSAPP_DEFAULT_INSTITUTION_ID=  # Default institution for incoming WhatsApp messages
```

All optional (WhatsApp features disabled when unset). Validated in `src/lib/env.ts`.

---

## Evolution API Integration

### Webhook payload (inbound message)

Evolution API sends POST with structure:
```json
{
  "event": "messages.upsert",
  "instance": "coursefile",
  "data": {
    "key": { "remoteJid": "60123456789@s.whatsapp.net", "fromMe": false, "id": "ABC123" },
    "message": { "conversation": "Hello JARVIS" },
    "pushName": "Ahmad",
    "messageTimestamp": 1733100000
  }
}
```

### Outbound (send text)

```
POST {EVOLUTION_API_URL}/message/sendText/{instance}
Headers: apikey: {EVOLUTION_API_KEY}
Body: { "number": "60123456789", "text": "Response from JARVIS..." }
```

### Outbound (send document)

```
POST {EVOLUTION_API_URL}/message/sendMedia/{instance}
Headers: apikey: {EVOLUTION_API_KEY}
Body: { "number": "60123456789", "mediatype": "document", "media": "base64...", "fileName": "Table4.docx" }
```

---

## Message Flow (detailed)

1. **Webhook receives** `messages.upsert` event
2. **Validate**: check `apikey` header or HMAC signature; ignore `fromMe: true` (echo)
3. **Extract**: phone number (strip `@s.whatsapp.net`), message text, push name
4. **Enqueue** BullMQ job: `{ phone, text, pushName, instanceId, messageId }`
5. **Worker picks up**:
   a. Find or create `whatsapp_contacts` row for this phone + institution
   b. Find or create `whatsapp_conversations` row (one active conversation per contact)
   c. Load last 30 messages from `whatsapp_messages` as history
   d. Run `routeRequest(text)` to determine agent
   e. Build system prompt with `buildSystemPrompt(agentId, { rulesetSummary, institutionContext })`
   f. Call `provider.streamChat()`, collect full response
   g. Insert user message + assistant message into `whatsapp_messages`
   h. Split response if >4096 chars, send via Evolution API
   i. Update `whatsapp_conversations.updated_at`

---

## Error Handling

- **LLM unavailable** (no API key): reply "AI service is temporarily unavailable. Please try again later."
- **LLM timeout/error**: reply "I encountered an error processing your message. Please try again."
- **Job retry**: 3 attempts with exponential backoff (matches export queue pattern)
- **Unknown message types** (images, audio without text): reply "I can currently only process text messages. Please send your question as text."

---

## WhatsApp Message Limits

- Max text message: 4096 characters
- Split long responses at paragraph boundaries when possible
- Prefix split messages with "(1/N)..." pattern

---

## Security

- Webhook signature validation (if Evolution API supports HMAC)
- API key header validation as fallback
- Rate limiting on the webhook endpoint (reuse existing `rateLimit` with phone-based key)
- No PII logged (phone numbers, message content)
- Service-role Supabase client in worker only
- WhatsApp tables have RLS enabled but service-role bypasses it

---

## Out of Scope (future)

- Document upload/download via WhatsApp (Phase 2)
- Multi-institution routing
- Linking WhatsApp contacts to existing Supabase users
- WhatsApp group support
- Media message processing (images, audio, video)
- Read receipts / typing indicators
- Message templates for proactive outreach
