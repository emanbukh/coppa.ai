import "server-only";
import { NextResponse } from "next/server";
import { getCurrentUser, getActiveMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { jsonError } from "@/lib/http/errors";
import { listPacks, purchasePack } from "@/lib/credits/packs";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");

  const membership = await getActiveMembership();
  if (!membership) return jsonError(403, "no_institution", "No active institution.");

  const body = await request.json().catch(() => null);
  const packId = (body as Record<string, unknown> | null)?.["packId"];
  if (typeof packId !== "string") return jsonError(400, "invalid_pack", "Pack ID required.");

  const supabase = await createClient();
  const packs = await listPacks(supabase);

  try {
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://coursefile.ai";
    const result = await purchasePack(
      membership.institutionId,
      packId,
      packs,
      "web",
      `${appUrl}/workspace/settings/subscription?credit_success=1`,
      user.email ?? "",
    );
    return NextResponse.json({ url: result.paymentUrl });
  } catch (err) {
    return jsonError(400, "purchase_failed", err instanceof Error ? err.message : "Purchase failed.");
  }
}
