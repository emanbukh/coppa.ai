import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { can, isRole, type Permission, type Role } from "@/lib/rbac/roles";

export const ACTIVE_INSTITUTION_COOKIE = "coursefile_institution";

export interface SessionUser {
  id: string;
  email: string | null;
  fullName: string | null;
}

export interface ActiveMembership {
  institutionId: string;
  institutionName: string;
  institutionSlug: string;
  role: Role;
  /** Institution requires two-factor authentication for owners and admins. */
  requireMfaAdmins: boolean;
}

/** Verified current user (getUser() validates the JWT with Supabase Auth). */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  const meta = data.user.user_metadata as { full_name?: unknown } | undefined;
  return {
    id: data.user.id,
    email: data.user.email ?? null,
    fullName: typeof meta?.full_name === "string" ? meta.full_name : null,
  };
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  await requireSecondFactorIfEnrolled();
  return user;
}

/** Signed-in user who may still owe a second factor — ONLY for the /mfa challenge itself. */
export async function requireUserPendingMfa(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** Users with a verified factor must hold an aal2 session (also enforced in the proxy). */
async function requireSecondFactorIfEnrolled(): Promise<void> {
  const assurance = await getAssurance();
  if (assurance.next === "aal2" && assurance.current !== "aal2") redirect("/mfa");
}

export const listMemberships = cache(async (): Promise<ActiveMembership[]> => {
  const user = await getCurrentUser();
  if (!user) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("memberships")
    .select("role, institution:institutions(id, name, slug, require_mfa_admins)")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });
  if (error) throw new Error(`Failed to load memberships: ${error.message}`);
  return (data ?? []).flatMap((row) => {
    const inst = row.institution;
    if (!inst || !isRole(row.role)) return [];
    return [
      {
        institutionId: inst.id,
        institutionName: inst.name,
        institutionSlug: inst.slug,
        role: row.role,
        requireMfaAdmins: inst.require_mfa_admins,
      },
    ];
  });
});

/** Active membership without redirects (for route handlers). Null if signed out or no membership. */
export async function getActiveMembership(): Promise<ActiveMembership | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  const memberships = await listMemberships();
  const preferred = (await cookies()).get(ACTIVE_INSTITUTION_COOKIE)?.value;
  return memberships.find((m) => m.institutionId === preferred) ?? memberships[0] ?? null;
}

/** The membership the user is currently working in. Redirects to onboarding if none. */
export async function requireMembership(): Promise<ActiveMembership> {
  await requireUser();
  const memberships = await listMemberships();
  if (memberships.length === 0) redirect("/workspace/onboarding");
  const preferred = (await cookies()).get(ACTIVE_INSTITUTION_COOKIE)?.value;
  return memberships.find((m) => m.institutionId === preferred) ?? memberships[0]!;
}

/** Current and achievable authenticator assurance level for the session. */
export const getAssurance = cache(async (): Promise<{ current: "aal1" | "aal2"; next: "aal1" | "aal2" }> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return { current: data?.currentLevel === "aal2" ? "aal2" : "aal1", next: data?.nextLevel === "aal2" ? "aal2" : "aal1" };
});

/** True when the user has a verified factor but this session has not passed 2FA (API routes → 401). */
export async function mfaPending(): Promise<boolean> {
  const a = await getAssurance();
  return a.next === "aal2" && a.current !== "aal2";
}

/** Owner/admin of an institution that requires 2FA, without a two-factor session. */
export async function mfaSetupRequired(membership: ActiveMembership): Promise<boolean> {
  if (!membership.requireMfaAdmins || (membership.role !== "owner" && membership.role !== "admin")) return false;
  return (await getAssurance()).current !== "aal2";
}

export class ForbiddenError extends Error {
  constructor(permission: Permission) {
    super(`Missing permission: ${permission}`);
    this.name = "ForbiddenError";
  }
}

export function assertPermission(membership: ActiveMembership, permission: Permission): void {
  if (!can(membership.role, permission)) throw new ForbiddenError(permission);
}
