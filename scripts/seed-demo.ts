/**
 * `pnpm db:seed` — demo data for LOCAL development only.
 * Refuses to run unless NEXT_PUBLIC_SUPABASE_URL points at localhost/127.0.0.1.
 * Everything created is labelled DEMO; nothing here is a real institutional policy.
 * `pnpm db:seed --reset` deletes the demo institution and users first.
 */
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { emptyHistogram } from "@/lib/attainment/model";
import { BASELINE_RULESET } from "@/lib/academic/ruleset";
import { buildSkeleton } from "@/lib/templates/skeleton";
import { STARTER_TEMPLATES } from "@/lib/templates/schema";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const secret = process.env.SUPABASE_SECRET_KEY ?? "";
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url)) {
  console.error(`✗ Refusing to seed: NEXT_PUBLIC_SUPABASE_URL is "${url || "(unset)"}", not a local Supabase.`);
  process.exit(1);
}
if (!secret) {
  console.error("✗ SUPABASE_SECRET_KEY is not set. Run `pnpm setup:local` first.");
  process.exit(1);
}
const db = createClient<Database>(url, secret, { auth: { persistSession: false } });
const SLUG = "demo-university";
const PASSWORD = "coursefile-demo-2026";
const USERS = [
  { email: "owner@demo.local", name: "Dr Aisyah (Owner)", role: "owner" },
  { email: "qa@demo.local", name: "Encik Ravi (QA Officer)", role: "qa_officer" },
  { email: "leader@demo.local", name: "Dr Mei Ling (Programme Leader)", role: "programme_leader" },
  { email: "lecturer@demo.local", name: "Puan Farah (Lecturer)", role: "lecturer" },
] as const;

function must<T>(res: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (res.error || res.data == null) throw new Error(`${what}: ${res.error?.message ?? "no data"}`);
  return res.data as NonNullable<T>;
}

async function reset() {
  const { data: inst } = await db.from("institutions").select("id").eq("slug", SLUG).maybeSingle();
  if (inst) {
    // Cascades remove all tenant rows. Last-owner trigger allows cascade when the institution itself is deleted.
    must(await db.from("institutions").delete().eq("id", inst.id).select("id"), "delete institution");
  }
  const { data: list } = await db.auth.admin.listUsers({ perPage: 1000 });
  for (const u of list?.users ?? []) if (u.email?.endsWith("@demo.local")) await db.auth.admin.deleteUser(u.id);
  console.log("✓ Previous demo data removed");
}

async function main() {
  if (process.argv.includes("--reset")) await reset();
  const { data: existing } = await db.from("institutions").select("id").eq("slug", SLUG).maybeSingle();
  if (existing) {
    console.log("Demo data already exists. Use `pnpm db:seed --reset` to recreate it.");
    return;
  }

  const ids: Record<string, string> = {};
  for (const u of USERS) {
    const { data: created, error } = await db.auth.admin.createUser({
      email: u.email,
      password: PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: u.name },
    });
    if (error || !created.user) throw new Error(`create ${u.email}: ${error?.message ?? "no user"}`);
    ids[u.role] = created.user.id;
  }

  const inst = must(
    await db.from("institutions").insert({ name: "Demo University (local)", slug: SLUG, created_by: ids.owner! }).select("id").single(),
    "institution",
  );
  must(await db.from("memberships").insert(USERS.map((u) => ({ institution_id: inst.id, user_id: ids[u.role]!, role: u.role }))).select("id"), "memberships");

  // Ruleset: copy of the baseline with DEMO thresholds, clearly labelled and left unverified.
  const ruleset = must(
    await db
      .from("academic_rulesets")
      .insert({
        institution_id: inst.id,
        key: "demo-local",
        version: "0.0.1",
        status: "draft_unverified",
        source_reference: "DEMO DATA for local testing only — not an institutional or regulatory policy.",
        rules: { ...BASELINE_RULESET.rules, cloAttainmentThresholdPercent: 50, cloTargetPercent: 60 },
        created_by: ids.qa_officer!,
      })
      .select("id")
      .single(),
    "ruleset",
  );
  must(await db.from("institutions").update({ active_ruleset_id: ruleset.id }).eq("id", inst.id).select("id"), "active ruleset");

  const programme = must(
    await db.from("programmes").insert({ institution_id: inst.id, code: "BCS", name: "Bachelor of Computer Science (Demo)", level: "Bachelor" }).select("id").single(),
    "programme",
  );
  const plos = must(
    await db
      .from("programme_outcomes")
      .insert([
        { institution_id: inst.id, programme_id: programme.id, code: "PLO1", statement: "Apply computing knowledge to solve problems" },
        { institution_id: inst.id, programme_id: programme.id, code: "PLO2", statement: "Design software solutions that meet specified needs" },
        { institution_id: inst.id, programme_id: programme.id, code: "PLO3", statement: "Communicate technical information effectively" },
      ])
      .select("id, code"),
    "PLOs",
  );
  const course = must(
    await db.from("courses").insert({ institution_id: inst.id, programme_id: programme.id, code: "BCS2023", name: "Data Structures (Demo)", credits: 3 }).select("id").single(),
    "course",
  );
  const clos = must(
    await db
      .from("course_outcomes")
      .insert([
        { institution_id: inst.id, course_id: course.id, code: "CLO1", statement: "Analyse the time complexity of common data structure operations", taxonomy_level: "C4" },
        { institution_id: inst.id, course_id: course.id, code: "CLO2", statement: "Design tree and graph structures for a given problem", taxonomy_level: "C6" },
        { institution_id: inst.id, course_id: course.id, code: "CLO3", statement: "Understand hashing", taxonomy_level: null },
      ])
      .select("id, code"),
    "CLOs",
  );
  const clo = (c: string) => clos.find((x) => x.code === c)!.id;
  const plo = (p: string) => plos.find((x) => x.code === p)!.id;
  must(
    await db
      .from("clo_plo_mappings")
      .insert([
        { institution_id: inst.id, clo_id: clo("CLO1"), plo_id: plo("PLO1") },
        { institution_id: inst.id, clo_id: clo("CLO2"), plo_id: plo("PLO2") },
      ])
      .select("clo_id"),
    "mappings",
  );

  // Synthetic attainment (aggregates only), deterministic.
  const offering = must(
    await db
      .from("course_offerings")
      .insert({ institution_id: inst.id, course_id: course.id, session_label: "DEMO 2026-1", students: 40, imported_by: ids.lecturer! })
      .select("id")
      .single(),
    "offering",
  );
  const synth = (seed: number, centre: number) => {
    const h = emptyHistogram();
    let sum = 0;
    for (let i = 0; i < 40; i += 1) {
      const s = Math.max(0, Math.min(100, Math.round(centre + (((i * 37 + seed) % 41) - 20) * 1.5)));
      h[s]! += 1;
      sum += s;
    }
    return { histogram: h, score_sum: sum, assessed: 40 };
  };
  must(
    await db
      .from("clo_results")
      .insert([
        { offering_id: offering.id, clo_id: clo("CLO1"), institution_id: inst.id, ...synth(3, 68) },
        { offering_id: offering.id, clo_id: clo("CLO2"), institution_id: inst.id, ...synth(11, 49) },
        { offering_id: offering.id, clo_id: clo("CLO3"), institution_id: inst.id, ...synth(7, 61) },
      ])
      .select("clo_id"),
    "results",
  );

  // A templated document (assessment plan starter) by the lecturer.
  const { data: tpl } = await db.from("templates").select("id, definition").is("institution_id", null).eq("doc_type", "assessment_plan").maybeSingle();
  const def = STARTER_TEMPLATES.find((t) => t.docType === "assessment_plan")!.definition;
  const doc = must(
    await db
      .from("documents")
      .insert({
        institution_id: inst.id,
        doc_type: "assessment_plan",
        title: "BCS2023 Assessment plan (demo)",
        created_by: ids.lecturer!,
        course_id: course.id,
        template_id: tpl?.id ?? null,
      })
      .select("id")
      .single(),
    "document",
  );
  must(
    await db
      .from("document_versions")
      .insert({ document_id: doc.id, institution_id: inst.id, version: 1, content: buildSkeleton("BCS2023 Assessment plan (demo)", def) as never, created_by: ids.lecturer! })
      .select("id"),
    "document version",
  );

  console.log(`
✓ Demo data created: "Demo University (local)"
  Sign in at http://localhost:3000/login with password ${PASSWORD}:
${USERS.map((u) => `    ${u.email.padEnd(22)} ${u.role}`).join("\n")}
  Includes: programme BCS with 3 PLOs, course BCS2023 with 3 CLOs (one deliberately weak: "Understand hashing"),
  demo attainment for session "DEMO 2026-1", an unverified DEMO ruleset (threshold 50 / target 60), and an assessment plan.
`);
}

main().catch((err) => {
  console.error("✗ Seeding failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
