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
    }
  }

  return results;
}

export { getChartDefinitions } from "./templates";
export type { ChartDefinition } from "./templates";
export { renderChart, isQuickChartAvailable } from "./renderer";
export type { ChartConfig } from "./renderer";
