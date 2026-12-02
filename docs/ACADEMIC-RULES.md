# Academic Rules — coursefile.ai

> Permanent rule #7: **never fabricate academic requirements.** This document is the register of every rule the
> software enforces, where it comes from, and whether a qualified human has verified it.

## How rules work
- A **ruleset** (`src/lib/academic/ruleset.ts`, table `academic_rulesets`) has: `key`, semver `version`,
  `status` (`draft_unverified` → `verified` → `retired`), a mandatory `sourceReference`, and parameters.
- **Validators** (`src/lib/academic/validators.ts`) are pure functions that read ruleset parameters. They never
  contain regulator constants.
- A parameter that has not been verified is `null`; validators then return an `info` finding with
  `[TO VERIFY]` instead of guessing.
- Agents receive a ruleset summary in their system prompt and are instructed to label anything outside it as
  good practice or `[TO VERIFY]`.
- Once `verified`, a ruleset version is immutable (enforced by a database trigger); changes require a new version.
- **Workflow (Phase 1, live):** Settings → Rulesets → *New draft ruleset* (based on an existing one, with a
  mandatory source citation) → a QA officer/admin/owner ticks "I have checked every value against the cited
  source" and **Verify** (the database records who and when) → **Make active**. The active ruleset drives the
  course/programme validation panels and is injected into every AI agent prompt. Without a choice, the
  platform baseline applies.

## Shipped ruleset: `baseline-pedagogy@0.1.0` (status: draft_unverified)
| Parameter | Value | Source | Verified |
|---|---|---|---|
| Taxonomy levels | C1–C6 (cognitive) | Anderson & Krathwohl (2001), revised Bloom's taxonomy | ✗ |
| Measurable verbs per level | Common examples (define…create) | Same; widely published verb lists | ✗ |
| Discouraged verbs | understand, know, learn, appreciate, be aware of, be familiar with | Common outcome-writing guidance | ✗ |
| Assessment weights total | 100 % | Arithmetic definition of a weighting | n/a |
| Every CLO mapped to ≥ 1 PLO | enforced (error) | Constructive alignment good practice | ✗ |
| Every PLO covered (programme level) | enforced (warning) | Good practice | ✗ |
| Every CLO assessed | enforced (error) | Constructive alignment good practice | ✗ |
| Notional hours per credit | **null — [TO VERIFY]** | Regulator/institution specific | ✗ |
| Coursework / final-exam ratios | **not modelled — [TO VERIFY]** | Regulator/institution specific | ✗ |
| Psychomotor (P) and affective (A) levels | **not modelled — [TO VERIFY]** | Taxonomy choice varies by institution | ✗ |

## Validators implemented
| Code | Severity | Check |
|---|---|---|
| OUTCOME_UNMEASURABLE_VERB | error | Statement uses a discouraged verb |
| OUTCOME_NO_MEASURABLE_VERB | warning | Leading verb (after lead-ins such as "Students will be able to") is not in the ruleset |
| OUTCOME_LEVEL_MISMATCH | warning | Tagged level ≠ level implied by verb |
| OUTCOME_UNKNOWN_LEVEL | error | Level not defined by ruleset |
| MAPPING_UNKNOWN_CLO/PLO | error | Mapping references a non-existent outcome |
| CLO_UNMAPPED / PLO_UNCOVERED | error / warning | Alignment gaps |
| ASSESSMENT_TOTAL | error | Weights ≠ ruleset total |
| ASSESSMENT_NO_CLO / CLO_UNASSESSED | error | Assessment ↔ CLO gaps |
| SLT_RULE_UNVERIFIED | info | Notional hours constant missing |
| SLT_TOTAL_MISMATCH | error | SLT ≠ credits × hours-per-credit |

## Templates (Phase 2)
Templates are **structural** (sections, guidance, table columns), versioned, and follow the ruleset workflow:
draft (with mandatory citation of the official form) → QA verify (DB records verifier) → immutable → retire.
Platform starters (assessment plan, weekly lesson plan, CLO analysis) are generic structures labelled
"not an official form", seeded `draft_unverified`. **No Table 4 template is shipped** until the authoritative
field list is supplied (SME item 2). Tables may declare a purpose that enables document checks:

| Purpose | Required column keys | Checks run on the document |
|---|---|---|
| `assessment_plan` | assessment, weight, clos | numeric weights, total vs ruleset, each task maps to a CLO, every course CLO assessed, unknown CLOs |
| `clo_list` | code, statement, level | CLO code format + all outcome validators |
| `weekly_plan` | week, topic, clos | every course CLO scheduled, unknown CLOs |

Also: missing template sections / tables (warning), empty tables (info), document not linked to a course (info).

## Attainment & CQI (Phase 4)
| Parameter | Default | Meaning | Verified |
|---|---|---|---|
| `cloAttainmentThresholdPercent` | **null — [TO VERIFY]** | Score at/above which a student attains a CLO | Set per institution ruleset |
| `cloTargetPercent` | **null — [TO VERIFY]** | Share of students that must attain a CLO for it to be "met" | Set per institution ruleset |

Method implemented (institutions may define others; shown on every attainment page as [TO VERIFY]):
CLO rate = students with score ≥ threshold ÷ students assessed; CLO met when rate ≥ target; course-level PLO rate =
unweighted mean of mapped CLO rates. Results are stored as per-CLO aggregates (count, sum, 0–100 score histogram) so
thresholds can change without re-import; **student identifiers and individual scores are never stored**.
Import format is coursefile.ai's own per-course template (one row per student, one column per CLO) — institution-specific
layouts (open item) can be mapped onto it later. CQI reports are pre-filled with facts only; analysis and actions
are written by people (optionally drafted by TUAH with the attainment summary as context).

## Items requiring subject-matter-expert input (blocking Phase 2 templates)
1. **GSU** — the acronym is used in the product brief but its definition (and whether it is regulator- or
   institution-defined) has not been supplied. LEKIR asks users to confirm the definition rather than assuming.
2. **Table 4** — authoritative field list and template version for each target regulator/institution.
3. Notional learning hours per credit and any SLT breakdown rules.
4. Assessment policy constraints (coursework/final ratios, minimums, number of assessments).
5. Programme-level learning-outcome domains/clusters required by the target qualifications framework.
6. CQI cycle requirements (attainment thresholds and targets — now configurable per ruleset; PLO aggregation method
   across courses; reporting cadence; institution-specific results spreadsheet layouts).

Each item must be added as a ruleset parameter **with a citation to the authoritative document and version**,
then verified by a QA officer in-app (Phase 1 workflow).
