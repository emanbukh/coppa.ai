import { z } from "zod";
import { getActiveMembership, getCurrentUser, mfaPending } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { fromZod, jsonError } from "@/lib/http/errors";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  title: z.string().trim().min(1).max(200),
});

/** Rename a conversation. */
export async function PATCH(request: Request, ctx: RouteContext<"/api/conversations/[conversationId]">) {
  const { conversationId } = await ctx.params;
  const idParsed = z.uuid().safeParse(conversationId);
  if (!idParsed.success) return jsonError(400, "invalid_id", "Invalid conversation ID.");

  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");
  if (await mfaPending()) return jsonError(401, "mfa_required", "Two-factor verification required.");
  const membership = await getActiveMembership();
  if (!membership) return jsonError(403, "no_institution", "Join or create an institution first.");

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fromZod(parsed.error);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("conversations")
    .update({ title: parsed.data.title })
    .eq("id", idParsed.data)
    .eq("institution_id", membership.institutionId)
    .eq("user_id", user.id)
    .select("id, title")
    .single();

  if (error || !data) return jsonError(404, "not_found", "Conversation not found.");
  return Response.json({ conversation: data });
}

/** Delete a conversation and its messages (cascade). */
export async function DELETE(_request: Request, ctx: RouteContext<"/api/conversations/[conversationId]">) {
  const { conversationId } = await ctx.params;
  const idParsed = z.uuid().safeParse(conversationId);
  if (!idParsed.success) return jsonError(400, "invalid_id", "Invalid conversation ID.");

  const user = await getCurrentUser();
  if (!user) return jsonError(401, "unauthenticated", "Sign in required.");
  if (await mfaPending()) return jsonError(401, "mfa_required", "Two-factor verification required.");
  const membership = await getActiveMembership();
  if (!membership) return jsonError(403, "no_institution", "Join or create an institution first.");

  const supabase = await createClient();
  const { error } = await supabase
    .from("conversations")
    .delete()
    .eq("id", idParsed.data)
    .eq("institution_id", membership.institutionId)
    .eq("user_id", user.id);

  if (error) return jsonError(500, "delete_failed", "Could not delete conversation.");
  return new Response(null, { status: 204 });
}
