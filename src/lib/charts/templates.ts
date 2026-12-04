/**
 * Chart template builders for 8 charts across 6 document types.
 * Each builder takes flattened LLM data and returns a ChartConfig or null.
 */

import { ChartConfig } from "./renderer";

// ---------------------------------------------------------------------------
// IUC color palette
// ---------------------------------------------------------------------------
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

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function num(val: string | undefined): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function hasAll(data: Record<string, string>, keys: string[]): boolean {
  return keys.every((k) => data[k] !== undefined && data[k] !== "");
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
export type ChartDefinition = {
  placeholder: string;
  caption: string;
  build: (data: Record<string, string>) => ChartConfig | null;
};

// ---------------------------------------------------------------------------
// 1. JSU — Assessment matrix (CLO-PLO horizontal stacked bar)
// ---------------------------------------------------------------------------
const jsuAssessmentMatrix: ChartDefinition = {
  placeholder: "chart_assessment_clo_matrix",
  caption: "Assessment Distribution Across Assessment Types by CLO",
  build(data) {
    const requiredKeys = ["a1_clo1", "a1_clo2", "a1_clo3", "a1_clo4"];
    if (!hasAll(data, requiredKeys)) return null;

    const assessments = ["A1", "A2", "A2P", "A3"];
    const prefixes = ["a1", "a2", "a2p", "a3"];
    const colors = [IUC.darkTeal, IUC.teal, IUC.gold, IUC.lightGold];

    const datasets = prefixes.map((prefix, i) => ({
      label: assessments[i],
      data: [
        num(data[`${prefix}_clo1`]),
        num(data[`${prefix}_clo2`]),
        num(data[`${prefix}_clo3`]),
        num(data[`${prefix}_clo4`]),
      ],
      backgroundColor: colors[i],
      plugins: {
        datalabels: {
          color: "#fff",
          font: { weight: "bold" as const },
          formatter: (value: number) => (value > 0 ? value : ""),
        },
      },
    }));

    return {
      width: 650,
      height: 350,
      chart: {
        type: "horizontalBar",
        data: {
          labels: ["A1", "A2", "A2P", "A3"],
          datasets,
        },
        options: {
          responsive: false,
          scales: {
            xAxes: [{ stacked: true, ticks: { beginAtZero: true } }],
            yAxes: [{ stacked: true }],
          },
          plugins: {
            datalabels: {
              display: true,
              color: "#fff",
              font: { weight: "bold" },
              formatter: (value: number) => (value > 0 ? value : ""),
            },
          },
          legend: { position: "top" },
        },
      },
    };
  },
};

// ---------------------------------------------------------------------------
// 2. JSU — CLO distribution (horizontal bar with dashed reference line)
// ---------------------------------------------------------------------------
const jsuCloDistribution: ChartDefinition = {
  placeholder: "chart_clo_distribution",
  caption: "CLO Marks Distribution (reference line at 25)",
  build(data) {
    const keys = ["clo1_marks", "clo2_marks", "clo3_marks", "clo4_marks"];
    if (!hasAll(data, keys)) return null;

    const values = keys.map((k) => num(data[k]));

    return {
      width: 600,
      height: 320,
      chart: {
        type: "horizontalBar",
        data: {
          labels: ["CLO1", "CLO2", "CLO3", "CLO4"],
          datasets: [
            {
              label: "Marks",
              data: values,
              backgroundColor: IUC.teal,
            },
          ],
        },
        options: {
          responsive: false,
          scales: {
            xAxes: [
              {
                ticks: { beginAtZero: true, max: 40 },
              },
            ],
            yAxes: [{}],
          },
          plugins: {
            datalabels: {
              anchor: "end",
              align: "right",
              formatter: (_value: number, context: { dataIndex: number }) => {
                const v = values[context.dataIndex];
                const pct = ((v / 40) * 100).toFixed(0);
                return `${v} (${pct}%)`;
              },
            },
            annotation: {
              annotations: [
                {
                  type: "line",
                  mode: "vertical",
                  scaleID: "x-axis-0",
                  value: 25,
                  borderColor: IUC.red,
                  borderWidth: 2,
                  borderDash: [6, 4],
                  label: {
                    content: "25",
                    enabled: true,
                    position: "top",
                  },
                },
              ],
            },
          },
          legend: { display: false },
        },
      },
    };
  },
};

// ---------------------------------------------------------------------------
// 3. CQI — CLO attainment bar chart (green >=65%, red <65%)
// ---------------------------------------------------------------------------
const cqiAttainment: ChartDefinition = {
  placeholder: "chart_clo_attainment",
  caption: "CLO Attainment (target: 65%)",
  build(data) {
    const keys = [
      "att_clo1_attainment",
      "att_clo2_attainment",
      "att_clo3_attainment",
      "att_clo4_attainment",
    ];
    if (!hasAll(data, keys)) return null;

    const values = keys.map((k) => {
      const raw = data[k].replace("%", "").trim();
      return parseFloat(raw);
    });

    const bgColors = values.map((v) =>
      Number.isFinite(v) && v >= 65 ? IUC.green : IUC.red
    );

    return {
      width: 600,
      height: 350,
      chart: {
        type: "bar",
        data: {
          labels: ["CLO1", "CLO2", "CLO3", "CLO4"],
          datasets: [
            {
              label: "Attainment (%)",
              data: values.map((v) => (Number.isFinite(v) ? v : 0)),
              backgroundColor: bgColors,
            },
          ],
        },
        options: {
          responsive: false,
          scales: {
            yAxes: [
              {
                ticks: { beginAtZero: true, max: 100 },
                scaleLabel: { display: true, labelString: "Attainment (%)" },
              },
            ],
          },
          plugins: {
            annotation: {
              annotations: [
                {
                  type: "line",
                  mode: "horizontal",
                  scaleID: "y-axis-0",
                  value: 65,
                  borderColor: IUC.darkBlue,
                  borderWidth: 2,
                  borderDash: [6, 4],
                  label: {
                    content: "Target 65%",
                    enabled: true,
                    position: "right",
                  },
                },
              ],
            },
            datalabels: {
              anchor: "end",
              align: "top",
              formatter: (value: number) => `${value}%`,
            },
          },
          legend: { display: false },
        },
      },
    };
  },
};

// ---------------------------------------------------------------------------
// 4. CQI — Action status doughnut (Completed vs Pending)
// ---------------------------------------------------------------------------
const cqiActionStatus: ChartDefinition = {
  placeholder: "chart_action_status",
  caption: "CQI Action Item Status",
  build(data) {
    let completed = 0;
    let pending = 0;

    for (let i = 1; i <= 5; i++) {
      const action = data[`action${i}_action`];
      const evidence = (data[`action${i}_evidence`] || "").toLowerCase();
      if (!action || action.trim() === "") continue;

      if (evidence.includes("completed") || evidence.includes("done")) {
        completed++;
      } else {
        pending++;
      }
    }

    if (completed + pending === 0) return null;

    return {
      width: 450,
      height: 350,
      chart: {
        type: "doughnut",
        data: {
          labels: ["Completed", "Pending"],
          datasets: [
            {
              data: [completed, pending],
              backgroundColor: [IUC.green, IUC.amber],
            },
          ],
        },
        options: {
          responsive: false,
          plugins: {
            datalabels: {
              formatter: (value: number, ctx: { chart: { data: { datasets: Array<{ data: number[] }> } } }) => {
                const total = (ctx.chart.data.datasets[0].data as number[]).reduce(
                  (a: number, b: number) => a + b,
                  0
                );
                return total > 0 ? `${((value / total) * 100).toFixed(0)}%` : "";
              },
              color: "#fff",
              font: { weight: "bold" as const },
            },
          },
          legend: { position: "bottom" },
        },
      },
    };
  },
};

// ---------------------------------------------------------------------------
// 5. CAP — Assessment weight distribution bar chart
// ---------------------------------------------------------------------------
const capWeightDistribution: ChartDefinition = {
  placeholder: "chart_assessment_weights",
  caption: "Assessment Weight Distribution",
  build(data) {
    // Try assess1_weight..assess4_weight, then fall back to a1_weight variants
    const labels = ["A1", "A2", "A2P", "A3"];
    const primaryKeys = [
      "assess1_weight",
      "assess2_weight",
      "assess3_weight",
      "assess4_weight",
    ];
    const fallbackKeys = ["a1_weight", "a2_weight", "a2p_weight", "a3_weight"];

    const values = primaryKeys.map((pk, i) => {
      if (data[pk] !== undefined && data[pk] !== "") return num(data[pk]);
      return num(data[fallbackKeys[i]]);
    });

    if (values.every((v) => v === 0)) return null;

    return {
      width: 550,
      height: 350,
      chart: {
        type: "bar",
        data: {
          labels,
          datasets: [
            {
              label: "Weight (%)",
              data: values,
              backgroundColor: [
                IUC.darkTeal,
                IUC.teal,
                IUC.gold,
                IUC.lightGold,
              ],
            },
          ],
        },
        options: {
          responsive: false,
          scales: {
            yAxes: [
              {
                ticks: { beginAtZero: true, max: 100 },
                scaleLabel: { display: true, labelString: "Weight (%)" },
              },
            ],
          },
          plugins: {
            datalabels: {
              anchor: "end",
              align: "top",
              formatter: (value: number) => `${value}%`,
            },
          },
          legend: { display: false },
        },
      },
    };
  },
};

// ---------------------------------------------------------------------------
// 6. Table 4 — Credit hours pie chart
// ---------------------------------------------------------------------------
const table4CreditHours: ChartDefinition = {
  placeholder: "chart_credit_hours",
  caption: "Credit Hour Breakdown",
  build(data) {
    const all = [
      { label: "Lecture", key: "lecture_hours" },
      { label: "Tutorial", key: "tutorial_hours" },
      { label: "Practical", key: "practical_hours" },
      { label: "Self-Study", key: "self_study_hours" },
    ];

    const filtered = all
      .map((item) => ({ label: item.label, value: num(data[item.key]) }))
      .filter((item) => item.value > 0);

    if (filtered.length === 0) return null;

    const colors = [IUC.darkTeal, IUC.teal, IUC.gold, IUC.lightBlue];

    return {
      width: 450,
      height: 350,
      chart: {
        type: "pie",
        data: {
          labels: filtered.map((f) => f.label),
          datasets: [
            {
              data: filtered.map((f) => f.value),
              backgroundColor: colors.slice(0, filtered.length),
            },
          ],
        },
        options: {
          responsive: false,
          plugins: {
            datalabels: {
              formatter: (value: number, ctx: { chart: { data: { datasets: Array<{ data: number[] }> } } }) => {
                const total = (ctx.chart.data.datasets[0].data as number[]).reduce(
                  (a: number, b: number) => a + b,
                  0
                );
                return total > 0 ? `${((value / total) * 100).toFixed(0)}%` : "";
              },
              color: "#fff",
              font: { weight: "bold" as const },
            },
          },
          legend: { position: "bottom" },
        },
      },
    };
  },
};

// ---------------------------------------------------------------------------
// 7. Lesson Plan — Topic CLO coverage (horizontal stacked bar W1-W14)
// ---------------------------------------------------------------------------
const lessonPlanCoverage: ChartDefinition = {
  placeholder: "chart_topic_clo_coverage",
  caption: "Weekly CLO Coverage (W1–W14)",
  build(data) {
    const weeks = Array.from({ length: 14 }, (_, i) => `W${i + 1}`);
    const weekKeys = Array.from(
      { length: 14 },
      (_, i) => `week${i + 1}_clo`
    );

    // Determine which weeks have data
    const weekData = weekKeys.map((k) => data[k] || "");
    const filledWeeks = weekData.filter((v) => v.trim() !== "").length;
    if (filledWeeks < 4) return null;

    // Find all CLOs mentioned across all weeks
    const allClos = new Set<string>();
    weekData.forEach((val) => {
      val
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean)
        .forEach((c) => allClos.add(c));
    });

    const cloList = Array.from(allClos).sort();
    const cloColors = [
      IUC.darkTeal,
      IUC.teal,
      IUC.gold,
      IUC.lightGold,
      IUC.lightBlue,
      IUC.darkBlue,
    ];

    const datasets = cloList.map((clo, i) => ({
      label: clo,
      data: weekData.map((val) => {
        const present = val
          .split(",")
          .map((s) => s.trim().toUpperCase())
          .includes(clo);
        return present ? 1 : 0;
      }),
      backgroundColor: cloColors[i % cloColors.length],
    }));

    return {
      width: 700,
      height: 420,
      chart: {
        type: "horizontalBar",
        data: {
          labels: weeks,
          datasets,
        },
        options: {
          responsive: false,
          scales: {
            xAxes: [
              {
                stacked: true,
                ticks: { beginAtZero: true },
                scaleLabel: { display: true, labelString: "CLO Coverage" },
              },
            ],
            yAxes: [{ stacked: true }],
          },
          plugins: {
            datalabels: { display: false },
          },
          legend: { position: "top" },
        },
      },
    };
  },
};

// ---------------------------------------------------------------------------
// 8. Teaching Activities — SLT breakdown bar chart
// ---------------------------------------------------------------------------
const teachingActivitiesSlt: ChartDefinition = {
  placeholder: "chart_slt_breakdown",
  caption: "Student Learning Time (SLT) Breakdown",
  build(data) {
    const keys = [
      "face_to_face_hours",
      "independent_hours",
      "assessment_hours",
    ];
    if (!hasAll(data, keys)) return null;

    const values = keys.map((k) => num(data[k]));

    if (values.every((v) => v === 0)) return null;

    return {
      width: 500,
      height: 350,
      chart: {
        type: "bar",
        data: {
          labels: ["Face-to-Face", "Independent", "Assessment"],
          datasets: [
            {
              label: "Hours",
              data: values,
              backgroundColor: [IUC.darkTeal, IUC.teal, IUC.gold],
            },
          ],
        },
        options: {
          responsive: false,
          scales: {
            yAxes: [
              {
                ticks: { beginAtZero: true },
                scaleLabel: { display: true, labelString: "Hours" },
              },
            ],
          },
          plugins: {
            datalabels: {
              anchor: "end",
              align: "top",
              formatter: (value: number) => `${value}h`,
            },
          },
          legend: { display: false },
        },
      },
    };
  },
};

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------
const CHART_REGISTRY: Record<string, ChartDefinition[]> = {
  jsu: [jsuAssessmentMatrix, jsuCloDistribution],
  cqi: [cqiAttainment, cqiActionStatus],
  cap: [capWeightDistribution],
  table4: [table4CreditHours],
  lesson_plan: [lessonPlanCoverage],
  teaching_activities: [teachingActivitiesSlt],
};

/**
 * Returns the chart definitions for the given document type.
 * Returns an empty array if the doc type is not recognised.
 */
export function getChartDefinitions(docType: string): ChartDefinition[] {
  return CHART_REGISTRY[docType] ?? [];
}
