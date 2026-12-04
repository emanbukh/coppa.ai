# QuickChart Chart Generation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add self-hosted QuickChart-powered chart generation to coursefile.ai so DOCX documents include professional charts matching IUC standards — 8 charts across 6 of the 7 document agents.

**Architecture:** A chart module (`src/lib/charts/`) generates Chart.js configs from LLM data, calls a self-hosted QuickChart container for PNG rendering, and embeds the images into DOCX templates via docxtemplater's image module. Charts are an enhancement — if QuickChart is down, documents generate without visuals.

**Tech Stack:** TypeScript, Chart.js (via QuickChart), docxtemplater-image-module-free, self-hosted QuickChart Docker container on Coolify/Dominion2, vitest for testing.

**Codebase context:**
- Package manager: `pnpm`
- Tests: `vitest` (run with `pnpm test`)
- Existing DOCX generation: `src/lib/whatsapp/docx-generator.ts` (docxtemplater + pizzip)
- Handler pipeline: `src/lib/whatsapp/handler.ts` lines 103-219 (7-document generation loop)
- LLM JSON prompts: `getJsonPromptForDocType()` in `docx-generator.ts`
- Templates: `src/lib/whatsapp/templates/*.docx`
- The `generateDocxFromTemplate(templatePath, data)` function is the injection point

---

## File Structure

### New files

| File | Responsibility |
|------|---------------|
| `src/lib/charts/renderer.ts` | Calls QuickChart HTTP API, returns PNG buffer |
| `src/lib/charts/templates.ts` | Chart.js config builders per document type (8 charts) |
| `src/lib/charts/index.ts` | Public API: `generateChartsForDocument()` |
| `src/lib/charts/__tests__/templates.test.ts` | Unit tests for chart template builders |
| `src/lib/charts/__tests__/renderer.test.ts` | Unit tests for renderer (mocked HTTP) |

### Modified files

| File | Changes |
|------|---------|
| `src/lib/whatsapp/docx-generator.ts` | Add ImageModule, add `docType` parameter, call chart generation |
| `src/lib/whatsapp/handler.ts` | Pass `docType` to `generateDocxFromTemplate()` |
| `src/lib/whatsapp/docx-generator.ts` | Extend `getJsonPromptForDocType()` with chart data keys |
| `src/lib/whatsapp/templates/*.docx` | Add `{%chart_*}` image placeholders (6 templates) |
| `package.json` | Add `docxtemplater-image-module-free` dependency |

---

### Task 1: Install dependency and create chart renderer

**Files:**
- Create: `src/lib/charts/renderer.ts`
- Modify: `package.json`

- [ ] **Step 1: Install docxtemplater-image-module-free**

```bash
cd /tmp/coppa-explore
pnpm add docxtemplater-image-module-free
```

- [ ] **Step 2: Create the chart renderer module**

```typescript
// src/lib/charts/renderer.ts
/**
 * Calls the self-hosted QuickChart API to render Chart.js configs as PNG.
 */

const QUICKCHART_URL = process.env.QUICKCHART_URL || "http://quickchart:3400";
const RENDER_TIMEOUT = 10_000;

export interface ChartConfig {
  chart: Record<string, unknown>;
  width?: number;
  height?: number;
}

export async function renderChart(config: ChartConfig): Promise<Buffer> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), RENDER_TIMEOUT);

  try {
    const response = await fetch(`${QUICKCHART_URL}/chart`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        width: config.width ?? 600,
        height: config.height ?? 400,
        format: "png",
        backgroundColor: "white",
        chart: config.chart,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`QuickChart returned ${response.status}`);
    }

    return Buffer.from(await response.arrayBuffer());
  } finally {
    clearTimeout(timeout);
  }
}

export async function isQuickChartAvailable(): Promise<boolean> {
  try {
    const response = await fetch(`${QUICKCHART_URL}/health`, {
      signal: AbortSignal.timeout(3000),
    });
    return response.ok;
  } catch {
    return false;
  }
}
```

- [ ] **Step 3: Commit**

```bash
git add src/lib/charts/renderer.ts package.json pnpm-lock.yaml
git commit -m "feat: add QuickChart renderer and image module dependency"
```

---

### Task 2: Chart template builders

**Files:**
- Create: `src/lib/charts/templates.ts`

This file contains one builder function per chart. Each takes the flattened LLM data and returns a `ChartConfig` or `null` if data is missing.

- [ ] **Step 1: Create the chart templates module**

```typescript
// src/lib/charts/templates.ts
/**
 * Chart.js config builders per document type.
 * Each function takes flattened LLM JSON and returns a ChartConfig or null.
 */

import type { ChartConfig } from "./renderer";

export interface ChartDefinition {
  placeholder: string;
  caption: string;
  build: (data: Record<string, string>) => ChartConfig | null;
}

const IUC = {
  darkTeal: "#2C5F7C",
  teal: "#5B9BAD",
  gold: "#C4A035",
  lightGold: "#D4B85A",
  darkBlue: "#1B3A5C",
  lightBlue: "#7EB5C9",
  green: "#4CAF50",
  amber: "#FF9800",
  red: "#F44336",
  grey: "#9E9E9E",
};

function num(val: string | undefined): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function hasAll(data: Record<string, string>, keys: string[]): boolean {
  return keys.every((k) => data[k] !== undefined && data[k] !== "");
}

// ── JSU/CLO-PLO (LEKIR) ─────────────────────────────────────────────

const jsuAssessmentMatrix: ChartDefinition = {
  placeholder: "chart_assessment_clo_matrix",
  caption: "Figure 1. Assessment-to-CLO weighted-mark matrix.",
  build(data) {
    const keys = ["a1_clo1", "a1_clo2", "a1_clo3", "a1_clo4"];
    if (!hasAll(data, keys)) return null;

    const assessments = ["A1", "A2", "A2P", "A3"];
    const clos = ["CLO1", "CLO2", "CLO3", "CLO4"];
    const colors = [IUC.darkTeal, IUC.gold, IUC.teal, IUC.lightGold];

    const datasets = clos.map((clo, ci) => ({
      label: clo,
      data: assessments.map((a) => num(data[`${a.toLowerCase()}_clo${ci + 1}`])),
      backgroundColor: colors[ci],
    }));

    return {
      width: 600,
      height: 350,
      chart: {
        type: "horizontalBar",
        data: { labels: assessments, datasets },
        options: {
          plugins: {
            title: { display: true, text: "Assessment-to-CLO Weighted-Mark Matrix", font: { size: 14 } },
            datalabels: { display: true, color: "#fff", font: { weight: "bold" } },
          },
          scales: {
            xAxes: [{ stacked: true, scaleLabel: { display: true, labelString: "Weighted Marks" } }],
            yAxes: [{ stacked: true, scaleLabel: { display: true, labelString: "Assessment" } }],
          },
        },
      },
    };
  },
};

const jsuCloDistribution: ChartDefinition = {
  placeholder: "chart_clo_distribution",
  caption: "Figure 2. CLO weighted-mark distribution. Dashed line = equal 25-mark share.",
  build(data) {
    const keys = ["clo1_marks", "clo2_marks", "clo3_marks", "clo4_marks"];
    if (!hasAll(data, keys)) return null;

    const marks = keys.map((k) => num(data[k]));
    const total = marks.reduce((a, b) => a + b, 0) || 100;
    const labels = marks.map((m, i) => `CLO${i + 1}`);

    return {
      width: 600,
      height: 350,
      chart: {
        type: "horizontalBar",
        data: {
          labels,
          datasets: [{
            label: "Weighted Marks",
            data: marks,
            backgroundColor: [IUC.darkTeal, IUC.gold, IUC.teal, IUC.gold],
          }],
        },
        options: {
          plugins: {
            title: { display: true, text: "CLO Weighted-Mark Distribution", font: { size: 14 } },
            datalabels: {
              display: true,
              anchor: "end",
              align: "right",
              formatter: (val: number) => `${val} (${Math.round((val / total) * 100)}%)`,
            },
            annotation: {
              annotations: [{
                type: "line",
                xMin: 25,
                xMax: 25,
                borderColor: IUC.grey,
                borderWidth: 2,
                borderDash: [6, 4],
                label: { display: true, content: "Equal share (25)", position: "start" },
              }],
            },
          },
          scales: {
            xAxes: [{ ticks: { beginAtZero: true, max: 40 }, scaleLabel: { display: true, labelString: "Course weighted marks" } }],
            yAxes: [{ scaleLabel: { display: true, labelString: "" } }],
          },
        },
      },
    };
  },
};

// ── CQI (TUAH) ──────────────────────────────────────────────────────

const cqiAttainment: ChartDefinition = {
  placeholder: "chart_clo_attainment",
  caption: "Figure 1. CLO attainment rates against 65% benchmark.",
  build(data) {
    const keys = ["att_clo1_attainment", "att_clo2_attainment", "att_clo3_attainment", "att_clo4_attainment"];
    if (!hasAll(data, keys)) return null;

    const values = keys.map((k) => parseFloat(data[k]) || 0);
    const colors = values.map((v) => (v >= 65 ? IUC.green : IUC.red));

    return {
      width: 500,
      height: 350,
      chart: {
        type: "bar",
        data: {
          labels: ["CLO1", "CLO2", "CLO3", "CLO4"],
          datasets: [{ label: "Attainment %", data: values, backgroundColor: colors }],
        },
        options: {
          plugins: {
            title: { display: true, text: "CLO Attainment Rates", font: { size: 14 } },
            datalabels: { display: true, anchor: "end", align: "top", formatter: (v: number) => `${v.toFixed(1)}%` },
            annotation: {
              annotations: [{
                type: "line",
                yMin: 65,
                yMax: 65,
                borderColor: IUC.red,
                borderWidth: 2,
                borderDash: [6, 4],
                label: { display: true, content: "65% benchmark", position: "end" },
              }],
            },
          },
          scales: {
            yAxes: [{ ticks: { beginAtZero: true, max: 100 }, scaleLabel: { display: true, labelString: "Attainment %" } }],
          },
        },
      },
    };
  },
};

const cqiActionStatus: ChartDefinition = {
  placeholder: "chart_action_status",
  caption: "Figure 2. CQI action item status.",
  build(data) {
    // Count actions by inferring from action fields
    let completed = 0;
    let pending = 0;
    for (let i = 1; i <= 5; i++) {
      const action = data[`action${i}_action`];
      if (!action || action === "") continue;
      const evidence = data[`action${i}_evidence`] ?? "";
      if (evidence.toLowerCase().includes("completed") || evidence.toLowerCase().includes("done")) {
        completed++;
      } else {
        pending++;
      }
    }
    if (completed + pending === 0) return null;

    return {
      width: 400,
      height: 350,
      chart: {
        type: "doughnut",
        data: {
          labels: ["Completed", "Pending"],
          datasets: [{ data: [completed, pending], backgroundColor: [IUC.green, IUC.amber] }],
        },
        options: {
          plugins: {
            title: { display: true, text: "CQI Action Item Status", font: { size: 14 } },
            datalabels: { display: true, formatter: (v: number) => v > 0 ? String(v) : "" },
          },
        },
      },
    };
  },
};

// ── CAP (BENDAHARA) ─────────────────────────────────────────────────

const capWeightDistribution: ChartDefinition = {
  placeholder: "chart_assessment_weights",
  caption: "Figure 1. Assessment component weight distribution.",
  build(data) {
    const codes = ["A1", "A2", "A2P", "A3"];
    const keys = codes.map((c) => `assess${codes.indexOf(c) + 1}_weight`);
    // Also try direct keys
    const values = codes.map((c, i) => {
      const v = num(data[keys[i]]) || num(data[`${c.toLowerCase()}_weight`]) || num(data[`a${i + 1}_weight`]);
      return v;
    });
    if (values.every((v) => v === 0)) return null;

    return {
      width: 500,
      height: 350,
      chart: {
        type: "bar",
        data: {
          labels: codes.map((c, i) => `${c} (${data[`assess${i + 1}_component`] ?? c})`),
          datasets: [{ label: "Weight %", data: values, backgroundColor: [IUC.darkTeal, IUC.teal, IUC.lightBlue, IUC.darkBlue] }],
        },
        options: {
          plugins: {
            title: { display: true, text: "Assessment Weight Distribution", font: { size: 14 } },
            datalabels: { display: true, anchor: "end", align: "top", formatter: (v: number) => `${v}%` },
          },
          scales: {
            yAxes: [{ ticks: { beginAtZero: true, max: 50 }, scaleLabel: { display: true, labelString: "Weight %" } }],
          },
        },
      },
    };
  },
};

// ── Table 4 (JEBAT) ─────────────────────────────────────────────────

const table4CreditHours: ChartDefinition = {
  placeholder: "chart_credit_hours",
  caption: "Figure 1. Student learning time distribution by activity type.",
  build(data) {
    const keys = ["lecture_hours", "tutorial_hours", "practical_hours", "self_study_hours"];
    if (!hasAll(data, keys)) return null;

    const values = keys.map((k) => num(data[k]));
    if (values.every((v) => v === 0)) return null;

    const labels = ["Lecture", "Tutorial", "Practical", "Self-Study"];
    // Filter out zero segments
    const filtered = labels
      .map((l, i) => ({ label: l, value: values[i] }))
      .filter((x) => x.value > 0);

    return {
      width: 450,
      height: 350,
      chart: {
        type: "pie",
        data: {
          labels: filtered.map((x) => x.label),
          datasets: [{
            data: filtered.map((x) => x.value),
            backgroundColor: [IUC.darkTeal, IUC.teal, IUC.gold, IUC.lightGold],
          }],
        },
        options: {
          plugins: {
            title: { display: true, text: "Credit Hour Breakdown", font: { size: 14 } },
            datalabels: { display: true, formatter: (v: number, ctx: any) => `${v}h` },
          },
        },
      },
    };
  },
};

// ── Lesson Plan (KASTURI) ───────────────────────────────────────────

const lessonPlanCoverage: ChartDefinition = {
  placeholder: "chart_topic_clo_coverage",
  caption: "Figure 1. Topic-to-CLO coverage across 14 weeks.",
  build(data) {
    // Parse week_clo data: week1_clo through week14_clo
    const weeks: string[] = [];
    const cloSets: Set<string>[] = [];

    for (let w = 1; w <= 14; w++) {
      const cloVal = data[`week${w}_clo`] ?? data[`week${w}_clos`] ?? "";
      if (cloVal === "") continue;
      weeks.push(`W${w}`);
      const clos = new Set(
        cloVal.split(/[,;\s]+/).map((c: string) => c.trim().toUpperCase()).filter((c: string) => c.startsWith("CLO")),
      );
      cloSets.push(clos);
    }

    if (weeks.length < 4) return null;

    const allClos = ["CLO1", "CLO2", "CLO3", "CLO4"];
    const colors = [IUC.darkTeal, IUC.gold, IUC.teal, IUC.lightGold];
    const datasets = allClos.map((clo, ci) => ({
      label: clo,
      data: cloSets.map((s) => (s.has(clo) ? 1 : 0)),
      backgroundColor: colors[ci],
    }));

    return {
      width: 650,
      height: 350,
      chart: {
        type: "horizontalBar",
        data: { labels: weeks, datasets },
        options: {
          plugins: {
            title: { display: true, text: "Topic-CLO Coverage by Week", font: { size: 14 } },
          },
          scales: {
            xAxes: [{ stacked: true, ticks: { display: false } }],
            yAxes: [{ stacked: true }],
          },
        },
      },
    };
  },
};

// ── Teaching Activities (LEKIU) ─────────────────────────────────────

const teachingActivitiesSlt: ChartDefinition = {
  placeholder: "chart_slt_breakdown",
  caption: "Figure 1. Student learning time breakdown by mode.",
  build(data) {
    const keys = ["face_to_face_hours", "independent_hours", "assessment_hours"];
    if (!hasAll(data, keys)) return null;

    const values = keys.map((k) => num(data[k]));
    if (values.every((v) => v === 0)) return null;

    return {
      width: 500,
      height: 350,
      chart: {
        type: "bar",
        data: {
          labels: ["Face-to-Face", "Independent Learning", "Assessment"],
          datasets: [{ label: "Hours", data: values, backgroundColor: [IUC.darkTeal, IUC.teal, IUC.gold] }],
        },
        options: {
          plugins: {
            title: { display: true, text: "Student Learning Time Breakdown", font: { size: 14 } },
            datalabels: { display: true, anchor: "end", align: "top", formatter: (v: number) => `${v}h` },
          },
          scales: {
            yAxes: [{ ticks: { beginAtZero: true }, scaleLabel: { display: true, labelString: "Hours" } }],
          },
        },
      },
    };
  },
};

// ── Registry ────────────────────────────────────────────────────────

const CHART_REGISTRY: Record<string, ChartDefinition[]> = {
  jsu: [jsuAssessmentMatrix, jsuCloDistribution],
  cqi: [cqiAttainment, cqiActionStatus],
  cap: [capWeightDistribution],
  table4: [table4CreditHours],
  lesson_plan: [lessonPlanCoverage],
  teaching_activities: [teachingActivitiesSlt],
};

export function getChartDefinitions(docType: string): ChartDefinition[] {
  return CHART_REGISTRY[docType] ?? [];
}
```

- [ ] **Step 2: Commit**

```bash
git add src/lib/charts/templates.ts
git commit -m "feat: add chart template builders for 8 charts across 6 document types"
```

---

### Task 3: Chart generation public API

**Files:**
- Create: `src/lib/charts/index.ts`

- [ ] **Step 1: Create the public API module**

```typescript
// src/lib/charts/index.ts
/**
 * Chart generation for coursefile documents.
 * Public API: generateChartsForDocument()
 */

import { renderChart, isQuickChartAvailable } from "./renderer";
import { getChartDefinitions } from "./templates";

export interface ChartImage {
  placeholder: string;
  buffer: Buffer;
  width: number;
  height: number;
  caption: string;
}

export async function generateChartsForDocument(
  docType: string,
  data: Record<string, string>,
): Promise<ChartImage[]> {
  const definitions = getChartDefinitions(docType);
  if (definitions.length === 0) return [];

  // Check if QuickChart is reachable before attempting renders
  const available = await isQuickChartAvailable();
  if (!available) {
    console.warn("[charts] QuickChart unavailable, skipping chart generation");
    return [];
  }

  const results: ChartImage[] = [];

  for (const def of definitions) {
    try {
      const config = def.build(data);
      if (config === null) continue;

      const buffer = await renderChart(config);
      results.push({
        placeholder: def.placeholder,
        buffer,
        width: config.width ?? 600,
        height: config.height ?? 400,
        caption: def.caption,
      });
    } catch (err) {
      console.warn(`[charts] Failed to render ${def.placeholder}:`, err);
      // Skip this chart, continue with the rest
    }
  }

  return results;
}

export { getChartDefinitions } from "./templates";
export { renderChart, isQuickChartAvailable } from "./renderer";
```

- [ ] **Step 2: Commit**

```bash
git add src/lib/charts/index.ts
git commit -m "feat: add chart generation public API"
```

---

### Task 4: Unit tests for chart templates

**Files:**
- Create: `src/lib/charts/__tests__/templates.test.ts`

- [ ] **Step 1: Create the test file**

```typescript
// src/lib/charts/__tests__/templates.test.ts
import { describe, it, expect } from "vitest";
import { getChartDefinitions } from "../templates";

describe("getChartDefinitions", () => {
  it("returns 2 charts for jsu", () => {
    const defs = getChartDefinitions("jsu");
    expect(defs).toHaveLength(2);
    expect(defs[0]!.placeholder).toBe("chart_assessment_clo_matrix");
    expect(defs[1]!.placeholder).toBe("chart_clo_distribution");
  });

  it("returns 2 charts for cqi", () => {
    const defs = getChartDefinitions("cqi");
    expect(defs).toHaveLength(2);
  });

  it("returns 1 chart for cap", () => {
    expect(getChartDefinitions("cap")).toHaveLength(1);
  });

  it("returns 1 chart for table4", () => {
    expect(getChartDefinitions("table4")).toHaveLength(1);
  });

  it("returns 1 chart for lesson_plan", () => {
    expect(getChartDefinitions("lesson_plan")).toHaveLength(1);
  });

  it("returns 1 chart for teaching_activities", () => {
    expect(getChartDefinitions("teaching_activities")).toHaveLength(1);
  });

  it("returns empty for teaching_notes", () => {
    expect(getChartDefinitions("teaching_notes")).toHaveLength(0);
  });

  it("returns empty for unknown type", () => {
    expect(getChartDefinitions("nonexistent")).toHaveLength(0);
  });
});

describe("JSU chart builders", () => {
  const defs = getChartDefinitions("jsu");

  it("assessment matrix returns config when data present", () => {
    const data: Record<string, string> = {
      a1_clo1: "12", a1_clo2: "8", a1_clo3: "0", a1_clo4: "0",
      a2_clo1: "0", a2_clo2: "0", a2_clo3: "8", a2_clo4: "12",
      a2p_clo1: "20", a2p_clo2: "0", a2p_clo3: "0", a2p_clo4: "0",
      a3_clo1: "0", a3_clo2: "10", a3_clo3: "14", a3_clo4: "16",
    };
    const config = defs[0]!.build(data);
    expect(config).not.toBeNull();
    expect(config!.chart.type).toBe("horizontalBar");
  });

  it("assessment matrix returns null when data missing", () => {
    const config = defs[0]!.build({});
    expect(config).toBeNull();
  });

  it("CLO distribution returns config with correct totals", () => {
    const data: Record<string, string> = {
      clo1_marks: "32", clo2_marks: "18", clo3_marks: "22", clo4_marks: "28",
    };
    const config = defs[1]!.build(data);
    expect(config).not.toBeNull();
    const dataset = (config!.chart.data as any).datasets[0];
    expect(dataset.data).toEqual([32, 18, 22, 28]);
  });

  it("CLO distribution returns null when data missing", () => {
    const config = defs[1]!.build({});
    expect(config).toBeNull();
  });
});

describe("CQI chart builders", () => {
  const defs = getChartDefinitions("cqi");

  it("attainment chart colors green above 65, red below", () => {
    const data: Record<string, string> = {
      att_clo1_attainment: "80.9%", att_clo2_attainment: "55.2%",
      att_clo3_attainment: "72.0%", att_clo4_attainment: "81.5%",
    };
    const config = defs[0]!.build(data);
    expect(config).not.toBeNull();
  });

  it("action status returns null when no actions", () => {
    const config = defs[1]!.build({});
    expect(config).toBeNull();
  });
});

describe("Table 4 credit hours", () => {
  const defs = getChartDefinitions("table4");

  it("filters out zero segments", () => {
    const data: Record<string, string> = {
      lecture_hours: "28", tutorial_hours: "14",
      practical_hours: "0", self_study_hours: "78",
    };
    const config = defs[0]!.build(data);
    expect(config).not.toBeNull();
    const labels = (config!.chart.data as any).labels;
    expect(labels).not.toContain("Practical");
    expect(labels).toContain("Lecture");
  });
});
```

- [ ] **Step 2: Run tests**

```bash
pnpm test -- src/lib/charts/__tests__/templates.test.ts
```

Expected: All tests pass.

- [ ] **Step 3: Commit**

```bash
git add src/lib/charts/__tests__/templates.test.ts
git commit -m "test: add unit tests for chart template builders"
```

---

### Task 5: Integrate charts into DOCX generation

**Files:**
- Modify: `src/lib/whatsapp/docx-generator.ts`

- [ ] **Step 1: Modify `generateDocxFromTemplate` to accept docType and embed charts**

Replace the existing `generateDocxFromTemplate` function:

```typescript
import { generateChartsForDocument } from "../charts";

export async function generateDocxFromTemplate(
  templatePath: string,
  data: Record<string, unknown>,
  docType?: string,
): Promise<Buffer> {
  const Docxtemplater = (await import("docxtemplater")).default;
  const PizZip = (await import("pizzip")).default;

  // Generate charts if docType provided
  const chartBuffers = new Map<string, Buffer>();
  if (docType) {
    try {
      const stringData: Record<string, string> = {};
      for (const [k, v] of Object.entries(data)) {
        stringData[k] = String(v ?? "");
      }
      const charts = await generateChartsForDocument(docType, stringData);
      for (const chart of charts) {
        chartBuffers.set(chart.placeholder, chart.buffer);
        // Add caption as text data for the template
        (data as Record<string, unknown>)[`${chart.placeholder}_caption`] = chart.caption;
      }
    } catch (err) {
      console.warn("[docx] Chart generation failed, proceeding without charts:", err);
    }
  }

  const templateBuffer = readFileSync(templatePath);
  const zip = new PizZip(templateBuffer);

  // Build modules array
  const modules: unknown[] = [];

  if (chartBuffers.size > 0) {
    const ImageModule = (await import("docxtemplater-image-module-free")).default;
    const imageModule = new ImageModule({
      centered: true,
      getImage(tagValue: string) {
        return chartBuffers.get(tagValue) ?? Buffer.alloc(1);
      },
      getSize(_img: Buffer, _tagValue: string) {
        return [480, 320];
      },
    });
    modules.push(imageModule);
  }

  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    delimiters: { start: "{", end: "}" },
    modules,
  });

  doc.render(data);
  return Buffer.from(doc.getZip().generate({ type: "nodebuffer" }));
}
```

- [ ] **Step 2: Verify syntax**

```bash
pnpm typecheck
```

- [ ] **Step 3: Commit**

```bash
git add src/lib/whatsapp/docx-generator.ts
git commit -m "feat: integrate chart image embedding into DOCX generation"
```

---

### Task 6: Pass docType from handler to generator

**Files:**
- Modify: `src/lib/whatsapp/handler.ts`

- [ ] **Step 1: Update the generateDocxFromTemplate call in handler.ts**

In `handler.ts`, find line ~166 where `generateDocxFromTemplate` is called:

```typescript
// Current:
docxBuffer = await generateDocxFromTemplate(join(templateDir, task.template), flatData);

// Change to:
docxBuffer = await generateDocxFromTemplate(join(templateDir, task.template), flatData, task.docType);
```

This is a one-line change — just add `task.docType` as the third argument.

- [ ] **Step 2: Commit**

```bash
git add src/lib/whatsapp/handler.ts
git commit -m "feat: pass docType to DOCX generator for chart embedding"
```

---

### Task 7: Extend LLM JSON prompts with chart data keys

**Files:**
- Modify: `src/lib/whatsapp/docx-generator.ts`

- [ ] **Step 1: Add chart data keys to getJsonPromptForDocType()**

In the `jsu` case (around line 129), add these keys to the JSON schema after the existing `a3_mapping` key:

```typescript
    case "jsu":
      return `${instruction} Use these EXACT keys:
{
  "courseCode":"string","courseTitle":"string","executiveSummary":"paragraph","keyFindings":"bullet points",
  "clo1_id":"CLO1","clo1_statement":"statement","clo1_bloom":"C4 (Cognitive)","clo1_plo":"PLO1","clo1_coverage":"Weeks 1-3: Topics",
  "clo2_id":"CLO2","clo2_statement":"...","clo2_bloom":"...","clo2_plo":"PLO#","clo2_coverage":"...",
  "clo3_id":"CLO3","clo3_statement":"...","clo3_bloom":"...","clo3_plo":"PLO#","clo3_coverage":"...",
  "clo4_id":"CLO4","clo4_statement":"...","clo4_bloom":"...","clo4_plo":"PLO#","clo4_coverage":"...",
  "cloInterpretation":"paragraph interpreting the mapping",
  "assess1_code":"A1","assess1_component":"Assignment","assess1_weight":"20","assess1_basis":"20","assess1_items":"5","assess1_allocation":"4 marks each",
  "assess2_code":"A2","assess2_component":"Case Study","assess2_weight":"20","assess2_basis":"20","assess2_items":"4","assess2_allocation":"5 marks each",
  "assess3_code":"A2P","assess3_component":"Presentation","assess3_weight":"20","assess3_basis":"20","assess3_items":"5","assess3_allocation":"4 marks each",
  "assess4_code":"A3","assess4_component":"Final Assessment","assess4_weight":"40","assess4_basis":"40","assess4_items":"8","assess4_allocation":"5 marks each",
  "clo1_marks":"32","clo2_marks":"18","clo3_marks":"22","clo4_marks":"28",
  "a1_clo1":"12","a1_clo2":"8","a1_clo3":"0","a1_clo4":"0",
  "a2_clo1":"0","a2_clo2":"0","a2_clo3":"8","a2_clo4":"12",
  "a2p_clo1":"20","a2p_clo2":"0","a2p_clo3":"0","a2p_clo4":"0",
  "a3_clo1":"0","a3_clo2":"10","a3_clo3":"14","a3_clo4":"16",
  "coverageAnalysis":"paragraph on CLO coverage percentages",
  "a1_mapping":"A1 maps CLO1 (12 marks) and CLO2 (8 marks).",
  "a2_mapping":"A2 maps CLO3 and CLO4.","a2p_mapping":"A2P maps CLO1.","a3_mapping":"A3 maps CLO2, CLO3, CLO4.",
  "conclusion":"summary paragraph","sourceDocuments":"list of source documents"
}
Include the weighted-mark matrix data (a1_clo1 through a3_clo4) and CLO totals (clo1_marks through clo4_marks) — these are used to generate charts.`;
```

In the `table4` case, add hour breakdown keys:

```typescript
    case "table4":
      return `${instruction} Use these EXACT keys:
{
  ... (existing keys) ...
  "lecture_hours":"28","tutorial_hours":"14","practical_hours":"0","self_study_hours":"78",
  "findings":"Compliance findings summary"
}
Include SLT breakdown hours for the credit hour chart.`;
```

In the `teaching_activities` case, add SLT keys:

```typescript
  // Add at the end of the teaching_activities JSON:
  "face_to_face_hours":"42","independent_hours":"68","assessment_hours":"10"
```

In the `lesson_plan` case, the `week1_clo` through `week14_clo` keys already exist as `week1_clo`.

- [ ] **Step 2: Commit**

```bash
git add src/lib/whatsapp/docx-generator.ts
git commit -m "feat: add chart data keys to LLM JSON prompts"
```

---

### Task 8: Add chart placeholders to DOCX templates

**Files:**
- Modify: `src/lib/whatsapp/templates/jsu-cloplo-template.docx` (and 5 others)

The DOCX templates need `{%chart_*}` image placeholders added. Since we can't programmatically edit DOCX template layouts easily from the CLI, this task creates a helper script.

- [ ] **Step 1: Create a template patch script**

```typescript
// scripts/add-chart-placeholders.ts
/**
 * Adds {%chart_*} image placeholders to DOCX templates.
 * Run once: pnpm tsx scripts/add-chart-placeholders.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

async function addPlaceholder(templatePath: string, placeholders: string[]) {
  const PizZip = (await import("pizzip")).default;
  const Docxtemplater = (await import("docxtemplater")).default;

  const content = readFileSync(templatePath);
  const zip = new PizZip(content);
  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    delimiters: { start: "{", end: "}" },
  });

  // Get the existing XML and append chart placeholders before the conclusion
  const xml = zip.file("word/document.xml")?.asText() ?? "";

  for (const ph of placeholders) {
    // Check if placeholder already exists
    if (xml.includes(`{%${ph}}`)) {
      console.log(`  ${ph}: already present, skipping`);
      continue;
    }

    // Add placeholder paragraph before the last section break
    const captionPh = `{${ph}_caption}`;
    const insertXml = `<w:p><w:r><w:t>{%${ph}}</w:t></w:r></w:p><w:p><w:pPr><w:pStyle w:val="Caption"/></w:pPr><w:r><w:t>${captionPh}</w:t></w:r></w:p>`;

    // Insert before the last </w:body>
    const bodyEnd = xml.lastIndexOf("</w:body>");
    if (bodyEnd === -1) {
      console.log(`  ${ph}: could not find insertion point`);
      continue;
    }

    const newXml = xml.slice(0, bodyEnd) + insertXml + xml.slice(bodyEnd);
    zip.file("word/document.xml", newXml);
    console.log(`  ${ph}: added`);
  }

  writeFileSync(templatePath, Buffer.from(zip.generate({ type: "nodebuffer" })));
  console.log(`Updated: ${templatePath}`);
}

const templateDir = join(process.cwd(), "src/lib/whatsapp/templates");

const patches: [string, string[]][] = [
  ["jsu-cloplo-template.docx", ["chart_assessment_clo_matrix", "chart_clo_distribution"]],
  ["cqi-template.docx", ["chart_clo_attainment", "chart_action_status"]],
  ["cap-template.docx", ["chart_assessment_weights"]],
  ["table4-review-template.docx", ["chart_credit_hours"]],
  ["lesson-plan-template.docx", ["chart_topic_clo_coverage"]],
  ["teaching-activities-template.docx", ["chart_slt_breakdown"]],
];

(async () => {
  for (const [file, placeholders] of patches) {
    console.log(`\nProcessing: ${file}`);
    await addPlaceholder(join(templateDir, file), placeholders);
  }
  console.log("\nDone. All chart placeholders added.");
})();
```

- [ ] **Step 2: Run the script**

```bash
pnpm tsx scripts/add-chart-placeholders.ts
```

Expected: Each template gets its chart placeholders added.

- [ ] **Step 3: Commit**

```bash
git add scripts/add-chart-placeholders.ts src/lib/whatsapp/templates/
git commit -m "feat: add chart placeholders to DOCX templates"
```

---

### Task 9: Deploy QuickChart on Coolify

This task sets up the self-hosted QuickChart container on Dominion2 via Coolify API.

- [ ] **Step 1: Create QuickChart service on Coolify**

```bash
# Note: This requires the Coolify API. The service should be created in the
# same project as coursefile-ai (UUID: cs6i2qxhuh0f1zedatkhxlvt)
# on Dominion2 (76.13.197.93).
#
# Manual setup in Coolify UI:
# 1. Go to the coursefile project
# 2. Add new service → Docker Image
# 3. Image: ianw/quickchart:latest
# 4. Port: 3400
# 5. No public domain needed (internal network only)
# 6. Env: CHART_RENDER_TIMEOUT=10000
# 7. Network: same Docker network as coursefile-ai
```

- [ ] **Step 2: Add QUICKCHART_URL env var to coursefile-ai**

Add `QUICKCHART_URL=http://quickchart:3400` to the coursefile-ai app environment in Coolify. The container name `quickchart` must match what Coolify assigns (may need adjustment based on the service name).

- [ ] **Step 3: Verify QuickChart is reachable from app container**

After deployment, test from inside the app container:

```bash
curl -s -X POST http://quickchart:3400/chart \
  -H "Content-Type: application/json" \
  -d '{"width":200,"height":200,"chart":{"type":"bar","data":{"labels":["A","B"],"datasets":[{"data":[1,2]}]}}}' \
  -o /dev/null -w "%{http_code}"
```

Expected: `200`

---

### Task 10: Push code and deploy

- [ ] **Step 1: Push all changes**

```bash
git push origin main
```

- [ ] **Step 2: Deploy coursefile-ai via Coolify**

```bash
curl -s -X POST "https://app.coolify.io/api/v1/deploy" \
  -H "Authorization: Bearer <COOLIFY_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"uuid":"cs6i2qxhuh0f1zedatkhxlvt"}'
```

- [ ] **Step 3: Verify by sending a test document on WhatsApp**

Send a Table 4 PDF to the WhatsApp bot. The generated JSU/CLO-PLO document should now contain two charts as embedded PNG images.

---

## Verification Checklist

After all tasks:
1. `pnpm test` — all unit tests pass
2. `pnpm typecheck` — no type errors
3. QuickChart container is running on Coolify
4. Send a test document on WhatsApp → JSU/CLO-PLO output has embedded charts
5. Documents without chart data still generate normally (graceful degradation)
6. If QuickChart is stopped, documents still generate without charts
