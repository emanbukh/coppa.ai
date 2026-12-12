# Generation Progress Bar — Design Spec

**Goal:** Replace the static "Generating... this takes 3-5 minutes" button with a live progress bar showing pipeline stages, percentage, and completed-step log.

**Approach:** Stream progress events from `/api/generate` via SSE. The pipeline's existing `onProgress` callback writes to a `ReadableStream` instead of `console.log`. A new `GenerationProgress` component consumes the stream via `EventSource` and renders a progress bar with stage labels.

---

## 1. API Route Changes (`/api/generate/route.ts`)

Change the response from blocking JSON to an SSE stream (`text/event-stream`).

### SSE Event Format

```
event: progress
data: {"stage":"extract","message":"Extracting course information...","percent":5}

event: progress
data: {"stage":"validate","message":"Input validation: 2 issues found","percent":12}

event: progress
data: {"stage":"refs","message":"Found 12 academic references","percent":15}

event: progress
data: {"stage":"triggers","message":"CQI triggers: 1 flag","percent":18}

event: progress
data: {"stage":"doc","message":"Generating 1. Table 4 Improvement...","percent":20,"docIndex":0}

event: progress
data: {"stage":"doc","message":"1. Table 4 Improvement: score 92/100","percent":30,"docIndex":0,"score":92,"done":true}

event: progress
data: {"stage":"upload","message":"Uploading to Google Drive...","percent":95}

event: complete
data: {"generationId":"uuid","avgScore":89,"driveFolderUrl":"https://..."}

event: error
data: {"message":"Pipeline failed: insufficient credits"}
```

### Percentage Mapping

| Stage | Percent Range |
|---|---|
| Extract course info | 0–10% |
| Validate + search refs | 10–15% |
| CQI triggers | 15–20% |
| Document 1 (table4) | 20–30% |
| Document 2 (textbook) | 30–40% |
| Document 3 (lesson_plan) | 40–50% |
| Document 4 (jsu) | 50–60% |
| Document 5 (cap) | 60–70% |
| Document 6 (teaching_activities) | 70–80% |
| Document 7 (cqi) | 80–90% |
| Cross-doc check + DOCX/PDF build | 90–95% |
| Drive upload | 95–100% |

### Implementation

The `onProgress` callback writes SSE-formatted chunks to a `ReadableStream`. The route creates a `TransformStream`, passes the writable side to the pipeline, and returns the readable side as the response.

```typescript
const { readable, writable } = new TransformStream();
const writer = writable.getWriter();
const encoder = new TextEncoder();

const send = (event: string, data: object) => {
  writer.write(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
};

// Run pipeline in background (don't await before returning response)
void (async () => {
  try {
    await runPipeline({
      ...input,
      onProgress: async (message) => {
        const { stage, percent } = mapMessageToProgress(message);
        send("progress", { stage, message, percent });
      },
    });
    send("complete", { generationId, avgScore, driveFolderUrl });
  } catch (err) {
    send("error", { message: err instanceof Error ? err.message : String(err) });
  } finally {
    writer.close();
  }
})();

return new Response(readable, {
  headers: {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  },
});
```

The `mapMessageToProgress` function pattern-matches the pipeline's existing progress messages to determine stage and percentage. This keeps the pipeline unchanged — only the route handler changes.

---

## 2. New Component: `GenerationProgress`

**File:** `src/components/upload/generation-progress.tsx`

**Props:**
```typescript
interface GenerationProgressProps {
  generationUrl: string; // The SSE endpoint URL (POST response from /api/generate)
  onComplete: (result: { generationId: string; avgScore: number }) => void;
  onError: (message: string) => void;
}
```

**State:**
```typescript
const [percent, setPercent] = useState(0);
const [currentStage, setCurrentStage] = useState("Starting...");
const [completedSteps, setCompletedSteps] = useState<CompletedStep[]>([]);
const [error, setError] = useState<string | null>(null);
```

**Rendering:**

```
┌──────────────────────────────────────────┐
│ [████████████░░░░░░░░░░░░░░░░] 40%       │
│                                          │
│ Generating 3. Lesson Plan...             │
│                                          │
│ ✓ Extracted: MBA1123 (5 CLOs)            │
│ ✓ Found 12 academic references           │
│ ✓ 1. Table 4 Improvement — 92           │
│ ✓ 2. Textbook Outline — 88             │
└──────────────────────────────────────────┘
```

**Progress bar:** A `<div>` with `transition-all duration-500` on width. Navy primary background color. Height 8px, rounded.

**Stage label:** Bold 14px text below the bar showing the current action.

**Completed steps:** Scrollable list with checkmark icons and scores. Each doc shows its quality score when done.

**Error state:** Bar turns red (`--md-sys-color-error`), error message shown, "Try again" button appears.

**Complete state:** Bar reaches 100%, brief 1.5s pause showing "Generation complete!", then `onComplete` fires to redirect to step 3.

---

## 3. Changes to `file-upload.tsx`

Currently the component shows a button that changes text to "Generating..." when `isUploading` is true. Change this to:

1. When user clicks "Generate 7 coursefiles", POST to `/api/generate` with the file
2. The POST now returns an SSE stream instead of JSON
3. Switch the UI from button → `<GenerationProgress>` component
4. `GenerationProgress` reads the SSE stream and renders the progress bar
5. On complete, redirect to `/workspace/upload/generate?id={generationId}`

The file display (name, size) stays visible above the progress bar.

---

## 4. SSE Connection Handling

**EventSource limitation:** `EventSource` only supports GET requests. Since `/api/generate` is POST (with file upload), we use `fetch` with `ReadableStream` reader instead:

```typescript
const response = await fetch("/api/generate", { method: "POST", body: formData });
const reader = response.body!.getReader();
const decoder = new TextDecoder();

// Parse SSE events from chunks
```

This avoids changing the API method and handles the POST+stream pattern correctly.

**Reconnection:** Not applicable since we use fetch (not EventSource). If the connection drops:
- After 3 failed read attempts, show "Connection lost" message
- Provide link to step 3 (`/workspace/upload/generate?id={generationId}`) where Realtime subscriptions continue tracking

**Tab close:** Generation continues server-side. The `generation_events` and `coursefile_documents` tables are updated regardless of client connection.

---

## 5. No Database Changes

All progress tracking uses existing tables:
- `generation_events` — overall status (started/extracting/generating/completed/failed)
- `coursefile_documents` — per-document status and scores
- Supabase Realtime subscriptions on step 3 remain as fallback

---

## 6. Files to Create/Modify

| Action | File | Purpose |
|---|---|---|
| Create | `src/components/upload/generation-progress.tsx` | Progress bar component with SSE consumer |
| Modify | `src/app/api/generate/route.ts` | Change from JSON response to SSE stream |
| Modify | `src/components/app/file-upload.tsx` | Switch from button to GenerationProgress when generating |

No new dependencies. No database migrations.
