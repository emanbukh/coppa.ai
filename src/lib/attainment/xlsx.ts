import ExcelJS from "exceljs";

/** Template: header [Student, CLO1…], one example blank row, an Instructions sheet. */
export async function buildAttainmentTemplate(course: { code: string; name: string }, clos: Array<{ code: string; statement: string }>): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "coursefile.ai";
  const sheet = wb.addWorksheet("Scores");
  const header = sheet.addRow(["Student (optional label — not stored)", ...clos.map((c) => c.code)]);
  header.font = { bold: true };
  sheet.columns.forEach((col, i) => {
    col.width = i === 0 ? 36 : 10;
  });
  sheet.views = [{ state: "frozen", ySplit: 1, xSplit: 1 }];
  const info = wb.addWorksheet("Instructions");
  info.columns = [{ width: 16 }, { width: 90 }];
  info.addRow([`${course.code} — ${course.name}`]).font = { bold: true, size: 13 };
  info.addRow([]);
  info.addRow(["How to fill", "One row per student on the Scores sheet. Enter each student's score for each CLO as a percentage (0–100). Leave blank if not assessed."]);
  info.addRow(["Privacy", "coursefile.ai stores only per-CLO totals and score distributions. Student labels and individual scores are discarded after import."]);
  info.addRow(["Thresholds", "Attainment threshold and target come from your institution's active ruleset (Settings → Rulesets)."]);
  info.addRow([]);
  for (const c of clos) info.addRow([c.code, c.statement]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
