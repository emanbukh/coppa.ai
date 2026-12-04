/**
 * Template-based DOCX document generation using docxtemplater.
 * LLM outputs flat JSON with keys matching template {placeholders}.
 * docxtemplater fills the DOCX template with the data.
 */
import { readFileSync } from "node:fs";
import { generateChartsForDocument } from "../charts";

export async function generateDocxFromTemplate(
  templatePath: string,
  data: Record<string, unknown>,
  docType?: string,
): Promise<Buffer> {
  const Docxtemplater = (await import("docxtemplater")).default;
  const PizZip = (await import("pizzip")).default;

  // Build chart image map and inject captions if docType is provided.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const modules: any[] = [];
  let chartMap = new Map<string, Buffer>();

  if (docType) {
    try {
      const stringData: Record<string, string> = {};
      for (const [k, v] of Object.entries(data)) {
        stringData[k] = String(v ?? "");
      }
      const chartResults = await generateChartsForDocument(docType, stringData);
      chartMap = new Map(chartResults.map((chart) => {
        (data as Record<string, unknown>)[`${chart.placeholder}_caption`] = chart.caption;
        return [chart.placeholder, chart.buffer] as [string, Buffer];
      }));

      if (chartMap.size > 0) {
        // @ts-expect-error — no type declarations for this package
        const ImageModule = (await import("docxtemplater-image-module-free")).default;
        const imageModule = new ImageModule({
          centered: true,
          getImage(tagValue: string) {
            return chartMap.get(tagValue) ?? Buffer.alloc(0);
          },
          getSize() {
            return [480, 320] as [number, number];
          },
        });
        modules.push(imageModule);
      }
    } catch {
      // Chart generation failed — proceed without charts.
    }
  }

  const templateBuffer = readFileSync(templatePath);
  const zip = new PizZip(templateBuffer);
  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    delimiters: { start: "{", end: "}" },
    modules,
    // Return empty string for missing keys instead of "undefined"
    nullGetter() { return ""; },
  });

  doc.render(data);
  return Buffer.from(doc.getZip().generate({ type: "nodebuffer" }));
}

export async function convertDocxToPdf(docxBuffer: Buffer): Promise<Buffer | null> {
  try {
    const { convert } = await import("libreoffice-convert");
    const { promisify } = await import("node:util");
    const convertAsync = promisify(convert);
    return Buffer.from(await convertAsync(docxBuffer, ".pdf", undefined));
  } catch {
    return null;
  }
}

/**
 * Flatten nested LLM JSON into flat keys for templates.
 * Also maps common LLM field names to template field names.
 */
export function flattenForTemplate(data: Record<string, unknown>): Record<string, string> {
  const flat: Record<string, string> = {};

  // Filter out literal "undefined", "null", "..." values the LLM sometimes returns
  const clean = (v: string): string => {
    const trimmed = v.trim();
    if (trimmed === "undefined" || trimmed === "null" || trimmed === "...") return "";
    return trimmed;
  };

  for (const [key, value] of Object.entries(data)) {
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      flat[key] = clean(String(value));
    } else if (Array.isArray(value)) {
      // Arrays: flatten each item with index-based keys
      for (let i = 0; i < value.length; i++) {
        const item = value[i];
        if (typeof item === "object" && item !== null) {
          for (const [sk, sv] of Object.entries(item as Record<string, unknown>)) {
            flat[`${key}${i + 1}_${sk}`] = clean(String(sv ?? ""));
          }
        } else {
          flat[`${key}${i + 1}`] = clean(String(item ?? ""));
        }
      }
    } else if (typeof value === "object" && value !== null) {
      for (const [sk, sv] of Object.entries(value as Record<string, unknown>)) {
        flat[`${key}_${sk}`] = clean(String(sv ?? ""));
        flat[sk] = clean(String(sv ?? ""));
      }
    }
  }

  return flat;
}

