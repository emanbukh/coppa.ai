// scripts/add-chart-placeholders.ts
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

async function addPlaceholder(templatePath: string, placeholders: string[]) {
  const PizZip = (await import("pizzip")).default;

  const content = readFileSync(templatePath);
  const zip = new PizZip(content);

  let xml = zip.file("word/document.xml")?.asText() ?? "";

  for (const ph of placeholders) {
    if (xml.includes(`{%${ph}}`)) {
      console.log(`  ${ph}: already present, skipping`);
      continue;
    }

    const captionPh = `{${ph}_caption}`;
    const insertXml = `<w:p><w:r><w:t>{%${ph}}</w:t></w:r></w:p><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:sz w:val="18"/><w:color w:val="666666"/></w:rPr><w:t>${captionPh}</w:t></w:r></w:p>`;

    const bodyEnd = xml.lastIndexOf("</w:body>");
    if (bodyEnd === -1) {
      console.log(`  ${ph}: could not find insertion point`);
      continue;
    }

    xml = xml.slice(0, bodyEnd) + insertXml + xml.slice(bodyEnd);
    console.log(`  ${ph}: added`);
  }

  zip.file("word/document.xml", xml);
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
