import "server-only";
import { NextResponse } from "next/server";
import { getCurrentUser, getActiveMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { jsonError } from "@/lib/http/errors";
import { getCreditBalance, totalCredits } from "@/lib/credits/balance";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");

  const membership = await getActiveMembership();
  if (!membership) return jsonError(403, "no_institution", "No active institution.");

  const supabase = await createClient();
  const balance = await getCreditBalance(supabase, membership.institutionId);

  return NextResponse.json({
    monthly: balance.monthly_credits,
    purchased: balance.purchased_credits,
    total: totalCredits(balance),
    monthlyResetAt: balance.monthly_reset_at,
  });
}
