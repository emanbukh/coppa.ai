import ExcelJS from "exceljs";
import { exportDocumentSchema, type ExportDocument } from "./model";

/**
 * Render an ExportDocument to .xlsx. Each table becomes its own worksheet;
 * a "Summary" sheet holds the title, metadata and non-table content.
 */
export async function renderXlsx(input: ExportDocument): Promise<Buffer> {
  const doc = exportDocumentSchema.parse(input);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "coursefile.ai";
  workbook.created = new Date();

  const summary = workbook.addWorksheet("Summary");
  summary.columns = [{ width: 28 }, { width: 80 }];
  summary.addRow([doc.title]).font = { bold: true, size: 14 };
  if (doc.subtitle) summary.addRow([doc.subtitle]);
  for (const [k, v] of Object.entries(doc.metadata)) summary.addRow([k, v]);

  const usedNames = new Set(["Summary"]);
  let tableIndex = 0;
  for (const block of doc.blocks) {
    if (block.type === "table") {
      tableIndex += 1;
      const base = (block.caption ?? `Table ${tableIndex}`).replace(/[\\/?*[\]:]/g, " ").slice(0, 28).trim() || `Table ${tableIndex}`;
      let name = base;
      for (let n = 2; usedNames.has(name); n += 1) name = `${base.slice(0, 26)} ${n}`;
      usedNames.add(name);
      const sheet = workbook.addWorksheet(name);
      const header = sheet.addRow(block.header);
      header.font = { bold: true };
      header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8EAF6" } };
      for (const row of block.rows) sheet.addRow(block.header.map((_, i) => row[i] ?? ""));
      sheet.columns.forEach((col) => {
        col.width = 24;
      });
    } else if (block.type === "heading") {
      summary.addRow([]);
      summary.addRow([block.text]).font = { bold: true };
    } else if (block.type === "paragraph") {
      summary.addRow(["", block.text]);
    } else {
      for (const item of block.items) summary.addRow(["•", item]);
    }
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
