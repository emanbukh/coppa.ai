# QuickChart.io Chart Generation — Design Spec

**Date**: 2026-12-04
**Status**: Approved
**Approach**: C — Template Charts + LLM Data (Hybrid)

## Goal

Add chart generation to coursefile.ai so that generated DOCX documents include professional charts matching IUC standards. Charts are rendered by a self-hosted QuickChart container, embedded as PNG images via docxtemplater's image module. All 7 agents get charts where they add value.

## Architecture Overview

```
LLM JSON output
    │
    ▼
flattenForTemplate()
    │
    ▼
generateChartsForDocument(docType, data)
    │
    ├─ Look up chart templates for this document type
    ├─ Extract data values from flattened JSON
    ├─ Build Chart.js config per chart
    ├─ POST to QuickChart container → PNG buffer
    └─ Return array of {placeholder, buffer, caption}
    │
    ▼
docxtemplater + ImageModule
    │  Text placeholders → filled as before
    │  {%chart_*} placeholders → PNG images
    │
    ▼
DOCX with embedded charts
```

## Self-Hosted QuickChart Service

- **Image**: `ianw/quickchart:latest`
- **Port**: 3400 (internal Docker network only, no public domain)
- **Env**: `CHART_RENDER_TIMEOUT=10000`
- **Coolify**: New service in the coursefile project on Dominion2
- **Access**: `http://quickchart:3400/chart` from the app container

API contract:
```
POST http://quickchart:3400/chart
Content-Type: application/json

{
  "width": 600,
  "height": 400,
  "format": "png",
  "backgroundColor": "white",
  "chart": { <Chart.js config> }
}

→ Returns PNG binary
```

## Chart Module — `src/lib/charts/`

### File Structure

| File | Responsibility |
|------|---------------|
| `src/lib/charts/renderer.ts` | Calls QuickChart API, returns PNG buffer |
| `src/lib/charts/templates.ts` | Chart.js config templates per document type |
| `src/lib/charts/embedder.ts` | Integrates ImageModule into docxtemplater |
| `src/lib/charts/index.ts` | Public API: `generateChartsForDocument()` |

### Public Interface

```typescript
// index.ts
async function generateChartsForDocument(
  docType: string,
  data: Record<string, any>
): Promise<ChartImage[]>

type ChartImage = {
  placeholder: string   // e.g. 'chart_clo_distribution'
  buffer: Buffer         // PNG binary
  width: number
  height: number
  caption: string        // e.g. 'Figure 1. CLO weighted-mark distribution'
}
```

### renderer.ts

```typescript
const QUICKCHART_URL = process.env.QUICKCHART_URL || 'http://quickchart:3400';

async function renderChart(config: ChartConfig): Promise<Buffer> {
  const response = await fetch(`${QUICKCHART_URL}/chart`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      width: config.width || 600,
      height: config.height || 400,
      format: 'png',
      backgroundColor: 'white',
      chart: config.chart,
    }),
  });
  if (!response.ok) throw new Error(`QuickChart ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}
```

### templates.ts — Chart Configs Per Document Type

Each document type maps to an array of chart template functions. Each function takes the flattened data and returns a Chart.js config (or null if data is missing).

## Charts Per Document

### LEKIR — JSU/CLO-PLO Analysis (2 charts)

**Chart 1: Assessment-to-CLO Weighted-Mark Matrix**
- Type: Stacked horizontal bar (one bar per assessment, segments per CLO). This approximates the heatmap from the standard using native Chart.js — no custom plugins needed. Each segment's width = that assessment's weighted marks for that CLO. Data labels show the value inside each segment.
- Y-axis: A1, A2, A2P, A3
- Stacked segments: CLO1 (dark teal), CLO2 (gold), CLO3 (teal), CLO4 (light gold)
- Data labels inside each segment showing the mark value
- Data keys: `a1_clo1`, `a1_clo2`, ..., `a3_clo4` (4x4 = 16 values)

**Chart 2: CLO Weighted-Mark Distribution**
- Type: horizontalBar
- Y-axis: CLO1, CLO2, CLO3, CLO4
- X-axis: Course weighted marks (0-35)
- Dashed reference line at 25 (equal share)
- Colors: CLO1 dark teal, CLO2 gold, CLO3 teal, CLO4 gold (matching IUC palette)
- Data labels: "32 (32%)", "18 (18%)", etc.
- Data keys: `clo1_marks`, `clo2_marks`, `clo3_marks`, `clo4_marks`

### TUAH — CQI Report (2 charts)

**Chart 1: CLO Attainment Rates**
- Type: bar
- X-axis: CLO1, CLO2, CLO3, CLO4
- Y-axis: Attainment percentage (0-100%)
- Reference line at 50% (minimum benchmark)
- Color: green if >= 50%, red if < 50%
- Data keys: `clo1_attainment`, `clo2_attainment`, `clo3_attainment`, `clo4_attainment`

**Chart 2: CQI Action Status**
- Type: doughnut
- Segments: Completed, Pending, Overdue
- Colors: green, amber, red
- Data keys: `actions_completed`, `actions_pending`, `actions_overdue`

### BENDAHARA — Assessment Plan (1 chart)

**Chart 1: Assessment Weight Distribution**
- Type: bar
- X-axis: A1, A2, A2P, A3
- Y-axis: Weight percentage
- Colors: IUC blue palette
- Data keys: `a1_weight`, `a2_weight`, `a2p_weight`, `a3_weight`

### JEBAT — Table 4 (1 chart)

**Chart 1: Credit Hour Breakdown**
- Type: pie
- Segments: Lecture, Tutorial, Practical, Self-Study
- Colors: IUC palette
- Data keys: `lecture_hours`, `tutorial_hours`, `practical_hours`, `self_study_hours`

### KASTURI — Lesson Plan (1 chart)

**Chart 1: Topic-CLO Coverage**
- Type: horizontalBar (stacked)
- Y-axis: Week 1 through Week 14
- X-axis: CLO coverage
- Stacked by CLO (each CLO a different color)
- Data keys: `week1_clos`, `week2_clos`, ..., `week14_clos`

### LEKIU — Teaching Activities (1 chart)

**Chart 1: Student Learning Time Breakdown**
- Type: bar
- X-axis: Face-to-Face, Independent Learning, Assessment
- Y-axis: Hours
- Colors: IUC palette
- Data keys: `face_to_face_hours`, `independent_hours`, `assessment_hours`

### KASTURI — Teaching Notes

No charts. Text-heavy document.

## DOCX Template Changes

Each template gets `{%chart_*}` image placeholders where charts should appear, plus `{chart_*_caption}` text placeholders for figure captions.

Example for `jsu-cloplo-template.docx`:
- After Section 3 (Assessment Framework table): `{%chart_assessment_clo_matrix}` + `{chart_assessment_clo_matrix_caption}`
- Before Section 4 CLO table: `{%chart_clo_distribution}` + `{chart_clo_distribution_caption}`

## LLM Prompt Changes

Each agent's JSON schema (in `getJsonPromptForDocType()`) gets additional numeric keys appended. The LLM already computes this data for its text analysis — it now also emits the raw numbers.

### New JSON keys per agent

**LEKIR** (additional to existing):
```
a1_clo1, a1_clo2, a1_clo3, a1_clo4,
a2_clo1, a2_clo2, a2_clo3, a2_clo4,
a2p_clo1, a2p_clo2, a2p_clo3, a2p_clo4,
a3_clo1, a3_clo2, a3_clo3, a3_clo4
```

**TUAH** (new):
```
clo1_attainment, clo2_attainment, clo3_attainment, clo4_attainment,
actions_completed, actions_pending, actions_overdue
```

**JEBAT** (new):
```
lecture_hours, tutorial_hours, practical_hours, self_study_hours
```

**KASTURI** (new):
```
week1_clos through week14_clos (comma-separated CLO list per week)
```

**LEKIU** (new):
```
face_to_face_hours, independent_hours, assessment_hours
```

**BENDAHARA**: already outputs `a1_weight` through `a3_weight`.

## DOCX Image Embedding

### New dependency

```
npm install docxtemplater-image-module-free
```

### Integration in `docx-generator.ts`

```typescript
import ImageModule from 'docxtemplater-image-module-free';
import { generateChartsForDocument } from '../charts';

// In generateDocxFromTemplate():
// 1. Generate charts: const charts = await generateChartsForDocument(docType, data)
// 2. Build buffer map: chartBuffers.set(placeholder, buffer)
// 3. Configure ImageModule with getImage/getSize callbacks
// 4. Pass [imageModule] to docxtemplater modules option
```

The ImageModule callback `getImage(tagValue)` returns the PNG buffer for that placeholder. `getSize()` returns `[480, 320]` for standard charts (fits IUC document column width at 72 DPI).

## Error Handling

- **QuickChart down**: skip all charts, document generates without visuals
- **One chart fails**: skip that chart, generate the rest
- **LLM omits chart data**: skip charts for that document
- **Timeout**: 10 second limit per chart render
- **Never** block document generation because of a chart failure

## Modified Files

| File | Change |
|------|--------|
| `src/lib/charts/renderer.ts` | **new** — QuickChart API client |
| `src/lib/charts/templates.ts` | **new** — Chart.js configs per document type (8 charts across 6 agents) |
| `src/lib/charts/embedder.ts` | **new** — ImageModule integration helper |
| `src/lib/charts/index.ts` | **new** — public API |
| `src/lib/whatsapp/docx-generator.ts` | **modify** — add ImageModule, call generateChartsForDocument(), add docType parameter |
| `src/lib/whatsapp/handler.ts` | **modify** — pass docType to generateDocxFromTemplate() |
| `src/lib/whatsapp/templates/*.docx` | **modify** — add {%chart_*} placeholders (6 templates) |
| `package.json` | **modify** — add docxtemplater-image-module-free |
| Coolify | **new service** — QuickChart container |

## IUC Color Palette

Matching the standard document colors:

```typescript
const IUC_COLORS = {
  darkTeal: '#2C5F7C',
  teal: '#5B9BAD',
  gold: '#C4A035',
  lightGold: '#D4B85A',
  darkBlue: '#1B3A5C',
  lightBlue: '#7EB5C9',
  green: '#4CAF50',
  amber: '#FF9800',
  red: '#F44336',
  grey: '#9E9E9E',
};
```

## Cost

- Self-hosted QuickChart: free (Docker container, ~200MB RAM)
- docxtemplater-image-module-free: free (MIT license)
- Per document: ~100-200ms per chart render, 2-3 charts average = ~500ms added per document
- No external API costs
