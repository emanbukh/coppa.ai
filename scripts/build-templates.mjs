#!/usr/bin/env node
/**
 * Build 6 DOCX templates for IUC MBA COPPA document generation.
 * Each template uses {placeholder} tags for docxtemplater.
 * Run: node scripts/build-templates.mjs
 */

import {
  Document, Packer, Paragraph, Table, TableRow, TableCell, TextRun,
  HeadingLevel, AlignmentType, WidthType, BorderStyle, ShadingType,
  Header, Footer, PageNumber, PageBreak, Tab, TabStopType, TabStopPosition,
  convertInchesToTwip,
} from 'docx';
import { writeFileSync, statSync, mkdirSync } from 'fs';
import { join } from 'path';

// ─── Brand constants ───────────────────────────────────────────────────────
const NAVY   = '1B2A4A';
const TEAL   = '2E7D8C';
const GOLD   = 'C8A951';
const WHITE  = 'FFFFFF';
const FONT   = 'Calibri';

const OUT_DIR = join(import.meta.dirname, '..', 'src', 'lib', 'whatsapp', 'templates');
mkdirSync(OUT_DIR, { recursive: true });

// ─── Helpers ───────────────────────────────────────────────────────────────

/** Navy bold heading paragraph */
function heading(text, level = HeadingLevel.HEADING_2) {
  return new Paragraph({
    heading: level,
    spacing: { before: 240, after: 120 },
    children: [new TextRun({ text, bold: true, color: NAVY, font: FONT, size: level === HeadingLevel.HEADING_1 ? 32 : 26 })],
  });
}

/** Teal sub-heading */
function subHeading(text) {
  return new Paragraph({
    spacing: { before: 200, after: 80 },
    children: [new TextRun({ text, bold: true, color: TEAL, font: FONT, size: 22 })],
  });
}

/** Normal text paragraph (may contain {tags}) */
function para(text, opts = {}) {
  return new Paragraph({
    spacing: { after: 120 },
    alignment: opts.align,
    children: [new TextRun({ text, font: FONT, size: 22, ...opts })],
  });
}

/** Bold label + placeholder value on one line */
function labelValue(label, value) {
  return new Paragraph({
    spacing: { after: 80 },
    children: [
      new TextRun({ text: `${label}: `, bold: true, font: FONT, size: 22 }),
      new TextRun({ text: value, font: FONT, size: 22 }),
    ],
  });
}

/** Thin border style for table cells */
const thinBorder = { style: BorderStyle.SINGLE, size: 1, color: '999999' };
const cellBorders = { top: thinBorder, bottom: thinBorder, left: thinBorder, right: thinBorder };

/** Navy header cell */
function hCell(text, widthPct) {
  return new TableCell({
    shading: { type: ShadingType.CLEAR, fill: NAVY },
    borders: cellBorders,
    width: widthPct ? { size: widthPct, type: WidthType.PERCENTAGE } : undefined,
    children: [new Paragraph({ children: [new TextRun({ text, bold: true, color: WHITE, font: FONT, size: 20 })] })],
  });
}

/** Normal data cell */
function dCell(text, widthPct) {
  return new TableCell({
    borders: cellBorders,
    width: widthPct ? { size: widthPct, type: WidthType.PERCENTAGE } : undefined,
    children: [new Paragraph({ children: [new TextRun({ text, font: FONT, size: 20 })] })],
  });
}

/** Build a table from header array + data rows (each row = string[]) */
function buildTable(headers, rows, colWidths) {
  const headerRow = new TableRow({
    tableHeader: true,
    children: headers.map((h, i) => hCell(h, colWidths?.[i])),
  });
  const dataRows = rows.map(r => new TableRow({
    children: r.map((c, i) => dCell(c, colWidths?.[i])),
  }));
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [headerRow, ...dataRows],
  });
}

/** Cover page with IUC branding */
function coverPage(line1, line2, line3) {
  const children = [
    new Paragraph({ spacing: { before: 2400 } }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
      children: [new TextRun({ text: line1, bold: true, color: NAVY, font: FONT, size: 36 })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
      children: [new TextRun({ text: '', font: FONT, size: 12 })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 160 },
      children: [new TextRun({ text: line2, bold: true, color: TEAL, font: FONT, size: 28 })],
    }),
  ];
  if (line3) {
    children.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 160 },
      children: [new TextRun({ text: line3, color: GOLD, font: FONT, size: 24 })],
    }));
  }
  children.push(new Paragraph({ children: [new PageBreak()] }));
  return children;
}

/** Standard header & footer config */
function headerFooter(docName) {
  return {
    headers: {
      default: new Header({
        children: [new Paragraph({
          alignment: AlignmentType.RIGHT,
          children: [new TextRun({ text: 'MASTER OF BUSINESS ADMINISTRATION (MBA)', font: FONT, size: 18, color: NAVY, italics: true })],
        })],
      }),
    },
    footers: {
      default: new Footer({
        children: [new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new TextRun({ text: `${docName}  |  Page `, font: FONT, size: 16, color: '666666' }),
            new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 16, color: '666666' }),
          ],
        })],
      }),
    },
  };
}

/** Create Document with standard defaults */
function makeDoc(docName, children) {
  return new Document({
    styles: {
      default: {
        document: { run: { font: FONT, size: 22 } },
      },
    },
    sections: [{
      properties: {},
      ...headerFooter(docName),
      children,
    }],
  });
}

/** Write doc to file and log */
async function writeDoc(doc, filename) {
  const buf = await Packer.toBuffer(doc);
  const path = join(OUT_DIR, filename);
  writeFileSync(path, buf);
  const { size } = statSync(path);
  console.log(`  ✓ ${filename} (${(size / 1024).toFixed(1)} KB)`);
}

// ═══════════════════════════════════════════════════════════════════════════
// TEMPLATE 1: Table 4 Review & Improvement
// ═══════════════════════════════════════════════════════════════════════════
function buildTable4Review() {
  const children = [
    ...coverPage('INNOVATIVE UNIVERSITY COLLEGE', 'Table 4: Summary of Course Information'),

    heading('Section 1: Course Information'),
    buildTable(['Field', 'Value'], [
      ['Course Name', '{courseName}'],
      ['Course Code', '{courseCode}'],
      ['Classification', '{classification}'],
    ]),

    heading('Section 2: Synopsis'),
    para('{synopsis}'),

    heading('Section 3: Academic Staff'),
    labelValue('Staff 1', '{staff1}'),
    labelValue('Staff 2', '{staff2}'),
    labelValue('Staff 3', '{staff3}'),

    heading('Section 4: Semester & Year'),
    labelValue('Semester', '{semester}'),
    labelValue('Year Offered', '{yearOffered}'),

    heading('Section 5: Credit Value'),
    para('{creditValue}'),

    heading('Section 6: Pre-requisite'),
    para('{prerequisite}'),

    heading('Section 7: Course Learning Outcomes (CLO)'),
    buildTable(
      ['CLO', 'Outcome Statement', 'Mapped PLO', 'Teaching Methods', 'Assessment Methods'],
      [
        ['{clo1_id}', '{clo1_statement}', '{clo1_plo}', '{clo1_teaching}', '{clo1_assessment}'],
        ['{clo2_id}', '{clo2_statement}', '{clo2_plo}', '{clo2_teaching}', '{clo2_assessment}'],
        ['{clo3_id}', '{clo3_statement}', '{clo3_plo}', '{clo3_teaching}', '{clo3_assessment}'],
        ['{clo4_id}', '{clo4_statement}', '{clo4_plo}', '{clo4_teaching}', '{clo4_assessment}'],
      ],
    ),

    heading('Section 8: CLO-PLO Mapping Matrix'),
    para('{cloPloMatrix}'),

    heading('Section 9: Transferable Skills'),
    labelValue('Skill 1', '{skill1}'),
    labelValue('Skill 2', '{skill2}'),
    labelValue('Skill 3', '{skill3}'),

    heading('Section 10: SLT Distribution'),
    para('{sltDistribution}'),

    heading('Section 11: Special Requirements'),
    para('{specialRequirements}'),

    heading('Section 12: References'),
    para('{references}'),

    heading('Section 13: Additional Information'),
    para('{additionalInfo}'),

    heading('Compliance Findings'),
    buildTable(
      ['Section', 'Issue', 'Severity', 'Recommended Fix'],
      [['{findings}', '', '', '']],
    ),
  ];
  return makeDoc('Table 4 Review', children);
}

// ═══════════════════════════════════════════════════════════════════════════
// TEMPLATE 2: Lesson Plan
// ═══════════════════════════════════════════════════════════════════════════
function buildLessonPlan() {
  const children = [
    ...coverPage('INNOVATIVE UNIVERSITY COLLEGE', 'Course Outline, Lesson Plan and Assessment Brief'),

    // 1. Course Information
    heading('1. Course Information'),
    buildTable(['Field', 'Value'], [
      ['Course Code', '{courseCode}'],
      ['Course Title', '{courseTitle}'],
      ['Credit Value', '{creditValue}'],
      ['Prerequisite', '{prerequisite}'],
    ]),

    // 2. Synopsis
    heading('2. Course Synopsis'),
    para('{synopsis}'),

    // 3. CLO Mapping
    heading('3. CLO Mapping'),
    buildTable(
      ['CLO', 'Outcome Statement', 'Mapped PLO', 'Teaching / Assessment Methods'],
      Array.from({ length: 4 }, (_, i) => {
        const n = i + 1;
        return [`{clo${n}_id}`, `{clo${n}_statement}`, `{clo${n}_plo}`, `{clo${n}_methods}`];
      }),
    ),

    // 4. Weekly Lesson Plan (14 weeks)
    heading('4. Weekly Lesson Plan'),
    buildTable(
      ['Week', 'Topic and Subtopics', 'CLO', 'Teaching and Learning Activities', 'Student Preparation / Independent Learning', 'Assessment Milestone'],
      Array.from({ length: 14 }, (_, i) => {
        const n = i + 1;
        return [`${n}`, `{week${n}_topic}`, `{week${n}_clo}`, `{week${n}_activities}`, `{week${n}_preparation}`, `{week${n}_milestone}`];
      }),
    ),

    // 5. Assessment Plan Summary
    heading('5. Assessment Plan Summary'),
    buildTable(
      ['Assessment', 'Weight', 'Submission', 'Mapped CLO', 'Mode'],
      Array.from({ length: 5 }, (_, i) => {
        const n = i + 1;
        return [`{assess${n}_name}`, `{assess${n}_weight}`, `{assess${n}_submission}`, `{assess${n}_clo}`, `{assess${n}_mode}`];
      }),
    ),

    // 6. Assessment Briefs
    heading('6. Assessment Briefs'),
  ];

  // Generate 5 assessment brief sub-sections
  for (let b = 1; b <= 5; b++) {
    const p = `brief${b}`;
    children.push(
      subHeading(`Assessment Brief ${b}`),
      buildTable(['Field', 'Value'], [
        ['Course', `{${p}_course}`],
        ['Assessment', `{${p}_assessment}`],
        ['Weighting', `{${p}_weighting}`],
        ['Submission', `{${p}_submission}`],
        ['Mapped CLO', `{${p}_clo}`],
        ['Recommended Mode', `{${p}_mode}`],
      ]),
      labelValue('Purpose', `{${p}_purpose}`),
      labelValue('Requirements', `{${p}_requirements}`),
      labelValue('Evidence', `{${p}_evidence}`),
      subHeading(`Rubric - Assessment ${b}`),
      buildTable(
        ['Criterion', 'Weight', 'Excellent', 'Good', 'Satisfactory', 'Weak'],
        Array.from({ length: 3 }, (_, r) => {
          const rn = r + 1;
          return [
            `{${p}_rubric${rn}_criterion}`, `{${p}_rubric${rn}_weight}`,
            `{${p}_rubric${rn}_excellent}`, `{${p}_rubric${rn}_good}`,
            `{${p}_rubric${rn}_satisfactory}`, `{${p}_rubric${rn}_weak}`,
          ];
        }),
      ),
    );
  }

  return makeDoc('Lesson Plan', children);
}

// ═══════════════════════════════════════════════════════════════════════════
// TEMPLATE 3: Teaching Notes
// ═══════════════════════════════════════════════════════════════════════════
function buildTeachingNotes() {
  const children = [
    ...coverPage('INNOVATIVE UNIVERSITY COLLEGE', 'Teaching Notes', '{courseCode} - {courseTitle}'),
  ];

  for (let w = 1; w <= 14; w++) {
    const p = `week${w}`;
    children.push(
      heading(`Week ${w}: {${p}_title}`),
      labelValue('Learning Objectives', `{${p}_objectives}`),
      labelValue('Key Concepts', `{${p}_concepts}`),
      labelValue('Teaching Activities', `{${p}_activities}`),
      labelValue('Discussion Questions', `{${p}_questions}`),
      labelValue('References', `{${p}_references}`),
    );
  }

  return makeDoc('Teaching Notes', children);
}

// ═══════════════════════════════════════════════════════════════════════════
// TEMPLATE 4: JSU & CLO-PLO Analysis
// ═══════════════════════════════════════════════════════════════════════════
function buildJsuCloPlo() {
  const children = [
    ...coverPage('INNOVATIVE UNIVERSITY COLLEGE', 'JSU and CLO-PLO Analysis', '{courseCode} - {courseTitle}'),

    // 1. Executive Summary
    heading('1. Executive Summary'),
    para('{executiveSummary}'),
    subHeading('Key Findings'),
    para('{keyFindings}'),

    // 2. CLO-PLO Mapping
    heading('2. CLO-PLO Mapping'),
    buildTable(
      ['CLO', 'Outcome Statement', 'Bloom/MQF', 'PLO', 'Lesson-Plan Coverage'],
      Array.from({ length: 4 }, (_, i) => {
        const n = i + 1;
        return [`{clo${n}_id}`, `{clo${n}_statement}`, `{clo${n}_bloom}`, `{clo${n}_plo}`, `{clo${n}_coverage}`];
      }),
    ),
    subHeading('Interpretation'),
    para('{cloInterpretation}'),

    // 3. Assessment Framework
    heading('3. Assessment Framework'),
    buildTable(
      ['Code', 'Component', 'Course Weight', 'Raw Basis', 'Items', 'Allocation'],
      Array.from({ length: 4 }, (_, i) => {
        const n = i + 1;
        return [`{assess${n}_code}`, `{assess${n}_component}`, `{assess${n}_weight}`, `{assess${n}_basis}`, `{assess${n}_items}`, `{assess${n}_allocation}`];
      }),
    ),

    // 4. Coverage Analysis
    heading('4. CLO-PLO Coverage Analysis'),
    para('{coverageAnalysis}'),

    // 5. Assessment-to-CLO Mapping
    heading('5. Assessment-to-CLO Mapping'),
    subHeading('A1 Mapping'), para('{a1_mapping}'),
    subHeading('A2 Mapping'), para('{a2_mapping}'),
    subHeading('A2P Mapping'), para('{a2p_mapping}'),
    subHeading('A3 Mapping'), para('{a3_mapping}'),

    // 6. Conclusion
    heading('6. Conclusion'),
    para('{conclusion}'),
    labelValue('Source Documents', '{sourceDocuments}'),
  ];

  return makeDoc('JSU CLO-PLO Analysis', children);
}

// ═══════════════════════════════════════════════════════════════════════════
// TEMPLATE 5: Teaching Activities Proposal
// ═══════════════════════════════════════════════════════════════════════════
function buildTeachingActivities() {
  const children = [
    ...coverPage('ACADEMIC COURSE FILE', 'Proposal for Teaching and Learning Activities', '{courseCode} - {courseTitle}'),

    // Info table
    buildTable(['Field', 'Value'], [
      ['Programme', '{programme}'],
      ['Credit Value', '{creditValue}'],
      ['Coverage', '14-week lesson plan'],
      ['Proposal Purpose', '{proposalPurpose}'],
    ]),

    // Section 01
    heading('Section 01 - Proposal Overview'),
    para('{proposalOverview}'),
    subHeading('Summary'),
    para('{proposalSummary}'),
    subHeading('Design Priorities'),
    labelValue('Priority 1', '{priority1}'),
    labelValue('Priority 2', '{priority2}'),
    labelValue('Priority 3', '{priority3}'),
    labelValue('Priority 4', '{priority4}'),
    subHeading('Benefits'),
    buildTable(
      ['Student Engagement', 'Learning Evidence', 'Assessment Readiness'],
      [['{benefitEngagement}', '{benefitEvidence}', '{benefitReadiness}']],
    ),

    // Section 02
    heading('Section 02 - Rationale'),
    para('{rationale}'),
    subHeading('CLO-Activity Mapping'),
    buildTable(
      ['CLO', 'Learning Outcome', 'Mapped PLO', 'Activity Implication'],
      Array.from({ length: 4 }, (_, i) => {
        const n = i + 1;
        return [`{rationale_clo${n}_id}`, `{rationale_clo${n}_outcome}`, `{rationale_clo${n}_plo}`, `{rationale_clo${n}_implication}`];
      }),
    ),

    // Section 03
    heading('Section 03 - Current Lesson Plan Review'),
    subHeading('Gap Analysis'),
    buildTable(
      ['Area', 'Observation', 'Recommended Improvement'],
      Array.from({ length: 5 }, (_, i) => {
        const n = i + 1;
        return [`{gap${n}_area}`, `{gap${n}_observation}`, `{gap${n}_improvement}`];
      }),
    ),

    // Section 04
    heading('Section 04 - Activity Design'),
    subHeading('Activity Matrix'),
    buildTable(
      ['1. Diagnose', '2. Apply', '3. Exercise', '4. Recommend'],
      [['{activityMatrix}', '', '', '']],
    ),
    subHeading('Class Structure'),
    para('{classStructure}'),

    // Section 05
    heading('Section 05 - Weekly Activities (14 Weeks)'),
    buildTable(
      ['Wk', 'Topic/CLO', 'Activity and Method', 'Expected Evidence', 'Suggested Tool'],
      Array.from({ length: 14 }, (_, i) => {
        const n = i + 1;
        return [`${n}`, `{wa${n}_topic}`, `{wa${n}_activity}`, `{wa${n}_evidence}`, `{wa${n}_tool}`];
      }),
    ),
  ];

  return makeDoc('Teaching Activities Proposal', children);
}

// ═══════════════════════════════════════════════════════════════════════════
// TEMPLATE 6: CQI Report
// ═══════════════════════════════════════════════════════════════════════════
function buildCqiReport() {
  const children = [
    ...coverPage('INNOVATIVE UNIVERSITY COLLEGE', 'Continuous Quality Improvement Report', '{courseCode} - {courseTitle}'),

    // Info table
    buildTable(['Field', 'Value'], [
      ['Assessment Structure', '{assessmentStructure}'],
      ['Cohort Size', '{cohortSize}'],
      ['Reporting Basis', '{reportingBasis}'],
      ['CQI Benchmark', '{cqiBenchmark}'],
      ['Report Date', '{reportDate}'],
    ]),

    // 1. Executive Summary
    heading('1. Executive Summary'),
    subHeading('Key Metrics'),
    buildTable(
      ['Class Mean', 'Pass Rate', 'CLOs Attained', 'Students'],
      [['{classMean}', '{passRate}', '{closAttained}', '{studentCount}']],
    ),
    subHeading('CQI Priorities'),
    para('{cqiPriorities}'),

    // 2. CLO-PLO Mapping
    heading('2. CLO-PLO Mapping'),
    buildTable(
      ['CLO', 'Outcome Statement', 'PLO', 'Coverage', 'Interpretation'],
      Array.from({ length: 4 }, (_, i) => {
        const n = i + 1;
        return [`{cqi_clo${n}_id}`, `{cqi_clo${n}_statement}`, `{cqi_clo${n}_plo}`, `{cqi_clo${n}_coverage}`, `{cqi_clo${n}_interpretation}`];
      }),
    ),

    // 3. Student Performance
    heading('3. Student Performance'),
    buildTable(
      ['Student', 'A1/20', 'A2/20', 'A2P/20', 'A3/40', 'Total/100', 'Band'],
      [
        ...Array.from({ length: 5 }, (_, i) => {
          const n = i + 1;
          return [`{student${n}_name}`, `{student${n}_a1}`, `{student${n}_a2}`, `{student${n}_a2p}`, `{student${n}_a3}`, `{student${n}_total}`, `{student${n}_band}`];
        }),
        ['{classAvg_label}', '{classAvg_a1}', '{classAvg_a2}', '{classAvg_a2p}', '{classAvg_a3}', '{classAvg_total}', '{classAvg_band}'],
      ],
    ),

    // 4. CLO Attainment
    heading('4. CLO Attainment'),
    buildTable(
      ['CLO', 'PLO', 'Class Attainment', 'Benchmark', 'Status', 'Interpretation'],
      Array.from({ length: 4 }, (_, i) => {
        const n = i + 1;
        return [`{att_clo${n}_id}`, `{att_clo${n}_plo}`, `{att_clo${n}_attainment}`, `{att_clo${n}_benchmark}`, `{att_clo${n}_status}`, `{att_clo${n}_interpretation}`];
      }),
    ),

    // 5. Rubric-Level Findings
    heading('5. Rubric-Level Findings'),
    para('{rubricFindings}'),

    // 6. CQI Action Plan (PDCA)
    heading('6. CQI Action Plan (PDCA)'),
    buildTable(
      ['Finding', 'Action/Owner', 'Evidence/Due', 'Review/Verification'],
      Array.from({ length: 5 }, (_, i) => {
        const n = i + 1;
        return [`{action${n}_finding}`, `{action${n}_action}`, `{action${n}_evidence}`, `{action${n}_review}`];
      }),
    ),
  ];

  return makeDoc('CQI Report', children);
}

// ═══════════════════════════════════════════════════════════════════════════
// MAIN
// ═══════════════════════════════════════════════════════════════════════════
async function main() {
  console.log('Building 6 DOCX templates...\n');

  const templates = [
    { builder: buildTable4Review,       file: 'table4-review-template.docx' },
    { builder: buildLessonPlan,         file: 'lesson-plan-template.docx' },
    { builder: buildTeachingNotes,      file: 'teaching-notes-template.docx' },
    { builder: buildJsuCloPlo,          file: 'jsu-cloplo-template.docx' },
    { builder: buildTeachingActivities, file: 'teaching-activities-template.docx' },
    { builder: buildCqiReport,          file: 'cqi-template.docx' },
  ];

  for (const { builder, file } of templates) {
    const doc = builder();
    await writeDoc(doc, file);
  }

  console.log(`\nAll 6 templates written to ${OUT_DIR}`);
}

main().catch(err => { console.error(err); process.exit(1); });
