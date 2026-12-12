# Generation Progress SSE Enhancement — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade the generation progress indicator from polling (5s interval, 4 stages) to real-time SSE streaming with per-document detail, percentage, and completed-steps log.

**Architecture:** Change `/api/generate` from blocking JSON response to SSE stream using `TransformStream`. The pipeline's existing `onProgress` callback writes SSE events. Enhance `GenerationStatus` component to consume SSE when actively generating, falling back to polling for page-refresh recovery.

**Tech Stack:** Next.js 16 (App Router), React 19, TransformStream (Web Streams API), SSE via fetch + ReadableStream reader

---

## File Structure

| Action | File | Responsibility |
|---|---|---|
| Modify | `src/app/api/generate/route.ts` | Change from JSON response to SSE stream; map pipeline messages to structured progress events |
| Modify | `src/components/app/generation-status.tsx` | Add SSE consumer mode with per-document detail, percentage bar, completed-steps log |
| Modify | `src/components/app/file-upload.tsx` | Pass SSE response to GenerationStatus instead of showing static button |

No new files. No database changes. No new dependencies.

---

### Task 1: Convert `/api/generate` to SSE stream

**Files:**
- Modify: `src/app/api/generate/route.ts:148-180`

The route currently awaits `runPipeline()` then returns `NextResponse.json()`. Change it to return an SSE stream immediately while the pipeline runs in the background.

- [ ] **Step 1: Add progress message mapper**

At the top of `src/app/api/generate/route.ts` (after the imports), add a function that maps pipeline progress messages to structured events with stage and percentage:

```typescript
interface ProgressEvent {
  stage: "extract" | "validate" | "refs" | "triggers" | "doc" | "crosscheck" | "build" | "upload" | "complete";
  message: string;
  percent: number;
  docIndex?: number;
  score?: number;
  done?: boolean;
}

const DOC_LABELS = [
  "Table 4 Improvement", "Textbook Outline", "Lesson Plan",
  "JSU CLO-PLO Analysis", "Course Assessment Plan", "Teaching Activities", "CQI Report",
];

function mapProgress(message: string): ProgressEvent {
  if (message.startsWith("Extracting")) return { stage: "extract", message, percent: 5 };
  if (message.startsWith("Extracted:")) return { stage: "extract", message, percent: 10 };
  if (message.startsWith("Input validation")) return { stage: "validate", message, percent: 12 };
  if (message.startsWith("Searching academic")) return { stage: "refs", message, percent: 13 };
  if (message.startsWith("Found")) return { stage: "refs", message, percent: 15 };
  if (message.startsWith("Running MQA")) return { stage: "triggers", message, percent: 17 };
  if (message.startsWith("CQI triggers")) return { stage: "triggers", message, percent: 20 };

  // Per-document generation: "Generating 1. Table 4 Improvement..."
  const genMatch = message.match(/^Generating (\d)\./);
  if (genMatch) {
    const idx = parseInt(genMatch[1]!, 10) - 1;
    return { stage: "doc", message, percent: 20 + idx * 10, docIndex: idx };
  }

  // Per-document completion: "1. Table 4 Improvement: score 92/100 (1 retries)"
  const scoreMatch = message.match(/^(\d)\..+?score (\d+)\/100/);
  if (scoreMatch) {
    const idx = parseInt(scoreMatch[1]!, 10) - 1;
    const score = parseInt(scoreMatch[2]!, 10);
    return { stage: "doc", message, percent: 20 + (idx + 1) * 10, docIndex: idx, score, done: true };
  }

  if (message.startsWith("Checking cross-document")) return { stage: "crosscheck", message, percent: 91 };
  if (message.startsWith("Repairing")) return { stage: "crosscheck", message, percent: 92 };
  if (message.startsWith("Generating DOCX")) return { stage: "build", message, percent: 93 };
  if (message.startsWith("Storing documents")) return { stage: "build", message, percent: 95 };
  if (message.startsWith("Uploading to Google")) return { stage: "upload", message, percent: 97 };
  if (message.startsWith("Generation complete")) return { stage: "complete", message, percent: 100 };

  // Fallback — unknown message, don't change percent
  return { stage: "extract", message, percent: 0 };
}
```

- [ ] **Step 2: Replace the pipeline call and response with SSE stream**

Replace lines 148-180 in `src/app/api/generate/route.ts` (the `// Run pipeline` section). The old code:

```typescript
  // Run pipeline
  try {
    const result = await runPipeline({
      documentText,
      tenantConfig: config,
      userId: user.id,
      channel: "web",
      supabase,
      onProgress: async (message) => {
        console.log("[generate] progress:", message);
      },
    });

    return NextResponse.json(
      {
        eventId: result.eventId,
        // ...
      },
      { status: 200 },
    );
  } catch (err) {
    console.error("[generate] pipeline error:", err);
    return jsonError(500, "pipeline_error", ...);
  }
```

Replace with:

```typescript
  // Run pipeline with SSE streaming
  const encoder = new TextEncoder();
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();

  const send = async (event: string, data: object) => {
    try {
      await writer.write(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
    } catch { /* client disconnected */ }
  };

  // Run pipeline in background — don't await before returning the stream
  void (async () => {
    try {
      const result = await runPipeline({
        documentText,
        tenantConfig: config,
        userId: user.id,
        channel: "web",
        supabase,
        onProgress: async (message) => {
          console.log("[generate] progress:", message);
          const evt = mapProgress(message);
          if (evt.percent > 0) await send("progress", evt);
        },
      });

      await send("complete", {
        generationId: result.eventId,
        courseCode: result.courseContext.course.code,
        courseName: result.courseContext.course.name,
        avgScore: result.avgScore,
        documentsGenerated: result.results.length,
        driveFolderUrl: result.driveFolderUrl,
      });
    } catch (err) {
      console.error("[generate] pipeline error:", err);
      await send("error", {
        message: err instanceof Error ? err.message : "Generation failed",
      });
    } finally {
      try { await writer.close(); } catch { /* ignore */ }
    }
  })();

  return new Response(readable, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
```

- [ ] **Step 3: Run typecheck**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/app/api/generate/route.ts
git commit -m "feat: stream generation progress via SSE instead of blocking JSON"
```

---

### Task 2: Enhance `GenerationStatus` component with SSE consumer

**Files:**
- Modify: `src/components/app/generation-status.tsx`

The component currently polls `/api/generate/status` every 5s. Add a second mode: when given an SSE `Response` object, consume the stream directly for real-time updates with per-document detail.

- [ ] **Step 1: Add types and SSE parsing logic**

At the top of `src/components/app/generation-status.tsx`, add:

```typescript
interface ProgressEvent {
  stage: string;
  message: string;
  percent: number;
  docIndex?: number;
  score?: number;
  done?: boolean;
}

interface CompleteEvent {
  generationId: string;
  courseCode: string;
  courseName: string;
  avgScore: number;
  documentsGenerated: number;
  driveFolderUrl?: string;
}

interface CompletedStep {
  message: string;
  score?: number;
}

function parseSSE(chunk: string): Array<{ event: string; data: string }> {
  const events: Array<{ event: string; data: string }> = [];
  let currentEvent = "message";
  let currentData = "";
  for (const line of chunk.split("\n")) {
    if (line.startsWith("event: ")) {
      currentEvent = line.slice(7);
    } else if (line.startsWith("data: ")) {
      currentData = line.slice(6);
    } else if (line === "" && currentData) {
      events.push({ event: currentEvent, data: currentData });
      currentEvent = "message";
      currentData = "";
    }
  }
  return events;
}
```

- [ ] **Step 2: Add SSE stream consumer mode**

Add a new prop `sseResponse` and state for the detailed progress view. Update the component:

```typescript
interface GenerationStatusProps {
  /** When provided, consume this SSE response for real-time progress instead of polling */
  sseResponse?: Response | null;
  /** Called when generation completes */
  onComplete?: (result: CompleteEvent) => void;
}

const DOC_LABELS = [
  "Table 4 Improvement", "Textbook Outline", "Lesson Plan",
  "JSU CLO-PLO Analysis", "Course Assessment Plan", "Teaching Activities", "CQI Report",
];

export function GenerationStatus({ sseResponse, onComplete }: GenerationStatusProps = {}) {
  // Existing polling state
  const [data, setData] = useState<StatusResponse | null>(null);
  const [tick, setTick] = useState(0);

  // SSE state
  const [percent, setPercent] = useState(0);
  const [currentStage, setCurrentStage] = useState("Starting...");
  const [completedSteps, setCompletedSteps] = useState<CompletedStep[]>([]);
  const [sseComplete, setSseComplete] = useState<CompleteEvent | null>(null);
  const [sseError, setSseError] = useState<string | null>(null);
  const stepsRef = useRef<HTMLDivElement>(null);

  // SSE consumer effect
  useEffect(() => {
    if (!sseResponse?.body) return;
    let cancelled = false;
    const reader = sseResponse.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    void (async () => {
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done || cancelled) break;
          buffer += decoder.decode(value, { stream: true });
          const events = parseSSE(buffer);
          // Keep unparsed remainder
          const lastNewline = buffer.lastIndexOf("\n\n");
          buffer = lastNewline >= 0 ? buffer.slice(lastNewline + 2) : buffer;

          for (const { event, data } of events) {
            if (event === "progress") {
              const p: ProgressEvent = JSON.parse(data);
              setPercent(p.percent);
              setCurrentStage(p.message);
              if (p.done && p.score != null) {
                const label = p.docIndex != null ? DOC_LABELS[p.docIndex] ?? p.message : p.message;
                setCompletedSteps((prev) => [...prev, { message: label, score: p.score }]);
              } else if (p.stage !== "doc") {
                setCompletedSteps((prev) => [...prev, { message: p.message }]);
              }
            } else if (event === "complete") {
              const c: CompleteEvent = JSON.parse(data);
              setPercent(100);
              setCurrentStage("Generation complete!");
              setSseComplete(c);
              onComplete?.(c);
            } else if (event === "error") {
              const e = JSON.parse(data);
              setSseError(e.message);
            }
          }
          // Auto-scroll steps
          stepsRef.current?.scrollTo({ top: stepsRef.current.scrollHeight, behavior: "smooth" });
        }
      } catch {
        if (!cancelled) setSseError("Connection lost — check the coursefiles page for results.");
      }
    })();

    return () => { cancelled = true; reader.cancel().catch(() => {}); };
  }, [sseResponse, onComplete]);

  // ... existing polling logic stays (runs only when sseResponse is not provided) ...
```

- [ ] **Step 3: Add the detailed progress bar UI**

After the SSE consumer effect, add the SSE rendering path. This renders when `sseResponse` is provided:

```tsx
  // SSE mode rendering
  if (sseResponse) {
    if (sseError) {
      return (
        <div className="rounded-[16px] border border-[var(--md-sys-color-error)] p-4">
          <div className="flex items-center gap-3">
            <Icon name="error" size={24} className="text-[var(--md-sys-color-error)]" />
            <div className="flex-1">
              <p className="text-[14px] font-medium text-[var(--md-sys-color-on-surface)]">Generation failed</p>
              <p className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">{sseError}</p>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="rounded-[16px] border-2 border-[var(--md-sys-color-primary)] p-4" style={{ background: "var(--md-sys-color-primary-container)" }}>
        {/* Progress bar */}
        <div className="flex items-center gap-3 mb-2">
          <span className="text-[12px] font-medium text-[var(--md-sys-color-on-primary-container)] tabular-nums w-10 text-right">{percent}%</span>
          <div className="flex-1 h-2 rounded-full bg-[var(--md-sys-color-on-primary-container)]/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--md-sys-color-primary)] transition-[width] duration-700 ease-out"
              style={{ width: `${Math.max(2, percent)}%` }}
            />
          </div>
        </div>

        {/* Current stage */}
        <p className="text-[14px] font-semibold text-[var(--md-sys-color-on-primary-container)] mb-2">
          {currentStage}
        </p>

        {/* Completed steps log */}
        {completedSteps.length > 0 && (
          <div ref={stepsRef} className="max-h-40 overflow-y-auto space-y-1 mt-2 border-t border-[var(--md-sys-color-on-primary-container)]/10 pt-2">
            {completedSteps.map((step, i) => (
              <div key={i} className="flex items-center gap-2 text-[12px] text-[var(--md-sys-color-on-primary-container)]/80">
                <Icon name="check_circle" size={16} className="text-[var(--md-sys-color-primary)] shrink-0" />
                <span className="truncate">{step.message}</span>
                {step.score != null && (
                  <span className="ml-auto shrink-0 font-medium tabular-nums">{step.score}/100</span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ... existing polling rendering stays unchanged below ...
```

- [ ] **Step 4: Wrap the existing polling logic to skip when in SSE mode**

Wrap the existing `useEffect` for polling in a condition:

```typescript
  // Polling mode — only when SSE is not active
  useEffect(() => {
    if (sseResponse) return; // SSE mode active, skip polling
    // ... existing polling code ...
  }, [sseResponse, data?.active, tick]);
```

- [ ] **Step 5: Run typecheck**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/components/app/generation-status.tsx
git commit -m "feat: add SSE consumer mode to GenerationStatus with per-document progress"
```

---

### Task 3: Wire SSE into file-upload.tsx

**Files:**
- Modify: `src/components/app/file-upload.tsx`

Currently the `onGenerate` callback in the parent page calls `fetch("/api/generate", { method: "POST", body: formData })` and waits for JSON. Change it to pass the SSE response to `GenerationStatus`.

- [ ] **Step 1: Read the full file-upload.tsx to understand the onGenerate flow**

Read `src/components/app/file-upload.tsx` and find the `onGenerate` prop or internal handler. Also read the parent page `src/app/workspace/upload/page.tsx` to see how `onGenerate` is wired.

- [ ] **Step 2: Add SSE response state and GenerationStatus**

In `src/components/app/file-upload.tsx`, add state for the SSE response and render `GenerationStatus` when generating:

```typescript
import { GenerationStatus } from "@/components/app/generation-status";

// Inside the component:
const [sseResponse, setSseResponse] = useState<Response | null>(null);
```

Modify the generate handler (or the `onGenerate` prop callback) to store the response:

```typescript
const handleGenerate = async () => {
  if (!state.file || isUploading) return;
  setIsUploading(true);
  const formData = new FormData();
  formData.append("file", state.file);
  try {
    const response = await fetch("/api/generate", { method: "POST", body: formData });
    if (!response.ok) {
      const err = await response.json();
      // Handle error (show message)
      setIsUploading(false);
      return;
    }
    setSseResponse(response);
  } catch {
    setIsUploading(false);
  }
};
```

- [ ] **Step 3: Replace the button with GenerationStatus when SSE is active**

In the render, where the "Generating..." button is shown, replace with:

```tsx
{sseResponse ? (
  <GenerationStatus
    sseResponse={sseResponse}
    onComplete={(result) => {
      // Redirect to coursefiles page after a brief delay
      setTimeout(() => {
        window.location.href = `/workspace/coursefiles/${result.generationId}`;
      }, 1500);
    }}
  />
) : (
  <div className="flex justify-end">
    <Button
      variant="filled"
      icon="arrow_forward"
      onClick={handleGenerate}
      disabled={state.status !== "selected" || !canGenerate}
    >
      Generate 7 coursefiles
    </Button>
  </div>
)}
```

Remove the old `isUploading ? "Generating… this takes 3–5 minutes"` button text since `GenerationStatus` now handles all progress display.

- [ ] **Step 4: Run typecheck**

Run: `pnpm typecheck`
Expected: PASS

- [ ] **Step 5: Run tests**

Run: `pnpm test`
Expected: All 407 tests pass

- [ ] **Step 6: Commit**

```bash
git add src/components/app/file-upload.tsx
git commit -m "feat: wire SSE progress stream into file upload flow"
```

---

### Task 4: Final verification

- [ ] **Step 1: Run full verification**

```bash
pnpm verify
```

Expected: typecheck, lint, and unit tests all pass.

- [ ] **Step 2: Manual smoke test checklist**

If the dev server is running (`pnpm dev`):
1. Navigate to `/workspace/upload`
2. Upload a Table 4 file
3. Verify: button is replaced by progress bar
4. Verify: percentage increases in real-time
5. Verify: completed steps appear with checkmarks and scores
6. Verify: on completion, bar hits 100% and redirects to coursefiles page
7. Verify: if you close the tab and return, the polling-based status still shows on dashboard

- [ ] **Step 3: Commit docs update**

```bash
git add docs/superpowers/specs/2026-12-12-generation-progress-bar-design.md
git commit -m "docs: mark generation progress SSE spec as implemented"
```
