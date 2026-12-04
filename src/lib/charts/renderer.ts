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
