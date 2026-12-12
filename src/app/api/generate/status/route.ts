import "server-only";
import { NextResponse } from "next/server";
import { getCurrentUser, getActiveMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { jsonError } from "@/lib/http/errors";

export const dynamic = "force-dynamic";

/**
 * GET /api/generate/status
 * Returns the most recent active generation (started/extracting/searching/generating)
 * or the most recent completed/failed one. Used for polling generation progress.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");

  const membership = await getActiveMembership();
  if (!membership) return jsonError(403, "no_institution", "No active institution.");

  const supabase = await createClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;

  // Check for active generation first
  const { data: active } = await db
    .from("generation_events")
    .select("id, course_code, course_name, status, documents_generated, avg_quality_score, duration_ms, started_at, completed_at, channel")
    .eq("institution_id", membership.institutionId)
    .in("status", ["started", "extracting", "searching", "generating"])
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (active) {
    return NextResponse.json({ active: true, event: active });
  }

  // No active — return most recent completed/failed
  const { data: recent } = await db
    .from("generation_events")
    .select("id, course_code, course_name, status, documents_generated, avg_quality_score, duration_ms, started_at, completed_at, channel")
    .eq("institution_id", membership.institutionId)
    .in("status", ["completed", "failed"])
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return NextResponse.json({ active: false, event: recent ?? null });
}
