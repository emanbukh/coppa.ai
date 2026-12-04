// scripts/patch-templates-v2.ts
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const templateDir = join(process.cwd(), "src/lib/whatsapp/templates");

async function removeParagraphsWithPlaceholders(
  xml: string,
  placeholders: string[]
): Promise<{ xml: string; removed: number }> {
  let result = xml;
  let removed = 0;

  for (const ph of placeholders) {
    // Escape special regex chars in the placeholder
    const escaped = ph.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // Match a whole <w:p ...>...</w:p> that contains the placeholder
    const regex = new RegExp(`<w:p[ >][^]*?${escaped}[^]*?</w:p>`, "g");
    const before = result.length;
    result = result.replace(regex, "");
    if (result.length !== before) {
      console.log(`  Removed paragraph containing: ${ph}`);
      removed++;
    } else {
      console.log(`  Not found (skipped): ${ph}`);
    }
  }

  return { xml: result, removed };
}

async function patchLessonPlan(templatePath: string) {
  const PizZip = (await import("pizzip")).default;

  const content = readFileSync(templatePath);
  const zip = new PizZip(content);
  let xml = zip.file("word/document.xml")?.asText() ?? "";

  const placeholders = [
    // assess5 row placeholders
    "{assess5_name}",
    "{assess5_weight}",
    "{assess5_submission}",
    "{assess5_clo}",
    "{assess5_mode}",
    // brief5 section placeholders
    "{brief5_course}",
    "{brief5_assessment}",
    "{brief5_weighting}",
    "{brief5_submission}",
    "{brief5_clo}",
    "{brief5_mode}",
    "{brief5_purpose}",
    "{brief5_requirements}",
    "{brief5_evidence}",
    "{brief5_rubric1}",
    "{brief5_rubric2}",
    "{brief5_rubric3}",
    // Also catch any other brief5_* variants (rubric fields with sub-parts etc.)
  ];

  // Additionally, use a catch-all regex for any remaining {brief5_*} not explicitly listed
  const { xml: patched, removed } = await removeParagraphsWithPlaceholders(
    xml,
    placeholders
  );

  // Catch-all for any remaining {brief5_*} paragraphs
  let final = patched;
  const brief5CatchAll = /<w:p[ >][^]*?\{brief5_[^}]+\}[^]*?<\/w:p>/g;
  const catchAllMatches = final.match(brief5CatchAll);
  if (catchAllMatches) {
    final = final.replace(brief5CatchAll, "");
    console.log(`  Catch-all removed ${catchAllMatches.length} extra brief5_* paragraphs`);
  }

  zip.file("word/document.xml", final);
  writeFileSync(templatePath, Buffer.from(zip.generate({ type: "nodebuffer" })));
  console.log(`Updated: ${templatePath} (${removed} explicit placeholder paragraphs removed)`);
}

async function patchJsuTemplate(templatePath: string) {
  const PizZip = (await import("pizzip")).default;

  const content = readFileSync(templatePath);
  const zip = new PizZip(content);
  let xml = zip.file("word/document.xml")?.asText() ?? "";

  const insertXml = [
    `<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>4.1 CLO-Level Interpretation</w:t></w:r></w:p>`,
    `<w:p><w:r><w:t>{clo1_interpretation}</w:t></w:r></w:p>`,
    `<w:p><w:r><w:t>{clo2_interpretation}</w:t></w:r></w:p>`,
    `<w:p><w:r><w:t>{clo3_interpretation}</w:t></w:r></w:p>`,
    `<w:p><w:r><w:t>{clo4_interpretation}</w:t></w:r></w:p>`,
  ].join("");

  // Check if already patched
  if (xml.includes("{clo1_interpretation}")) {
    console.log("  CLO interpretation placeholders already present, skipping.");
    return;
  }

  const bodyEnd = xml.lastIndexOf("</w:body>");
  if (bodyEnd === -1) {
    console.error("  ERROR: could not find </w:body> in JSU template");
    return;
  }

  xml = xml.slice(0, bodyEnd) + insertXml + xml.slice(bodyEnd);
  console.log("  Added CLO interpretation section (clo1–clo4_interpretation)");

  zip.file("word/document.xml", xml);
  writeFileSync(templatePath, Buffer.from(zip.generate({ type: "nodebuffer" })));
  console.log(`Updated: ${templatePath}`);
}

(async () => {
  console.log("\n=== Patch 1: Lesson Plan — remove Brief 5 ===");
  await patchLessonPlan(join(templateDir, "lesson-plan-template.docx"));

  console.log("\n=== Patch 2: JSU — add CLO interpretations ===");
  await patchJsuTemplate(join(templateDir, "jsu-cloplo-template.docx"));

  console.log("\nDone.");
})();
