import type { Metadata } from "next";
import { ActionForm } from "@/components/app/action-form";
import { InviteForm } from "@/components/settings/invite-form";
import { Card } from "@/components/m3/card";
import { StatusChip } from "@/components/m3/status-chip";
import { ListRow } from "@/components/m3/list-row";
import { changeMemberRole, removeMember, resetMemberMfa, revokeInvitation } from "@/lib/actions/members";
import { requireMembership, requireUser } from "@/lib/auth/dal";
import { can, canAssignRole, ROLE_LABELS, ROLES } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";
import { mailEnabled } from "@/lib/mail/transport";

export const metadata: Metadata = { title: "Members" };
const dateFmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });

export default async function MembersPage() {
  const user = await requireUser();
  const membership = await requireMembership();
  const manage = can(membership.role, "members.manage");
  const supabase = await createClient();

  const [{ data: members }, { data: invitations }] = await Promise.all([
    supabase.from("memberships").select("id, role, user_id, created_at").eq("institution_id", membership.institutionId).order("created_at"),
    manage
      ? supabase
          .from("invitations")
          .select("id, email, role, expires_at")
          .eq("institution_id", membership.institutionId)
          .is("accepted_at", null)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] as { id: string; email: string; role: string; expires_at: string }[] }),
  ]);
  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, full_name, email")
    .in("id", (members ?? []).map((m) => m.user_id));
  const profileById = new Map((profiles ?? []).map((p) => [p.id, p]));
  const assignable = ROLES.filter((r) => canAssignRole(membership.role, r));

  return (
    <div className="grid gap-6 max-w-3xl">
      <div>
        <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">Members</h1>
        <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)]">{membership.institutionName}</p>
      </div>

      <Card variant="outlined" className="p-0 overflow-hidden">
        <ul className="divide-y divide-[var(--md-sys-color-outline-variant)]">
          {(members ?? []).map((m) => {
            const profile = profileById.get(m.user_id);
            const editable = manage && m.user_id !== user.id && (m.role !== "owner" || membership.role === "owner");
            return (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[16px] font-medium text-[var(--md-sys-color-on-surface)] truncate">
                    {profile?.full_name ?? profile?.email ?? "Member"}
                    {m.user_id === user.id && (
                      <span className="ml-2 text-[12px] text-[var(--md-sys-color-on-surface-variant)]">(you)</span>
                    )}
                  </p>
                  <p className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                    {profile?.email} · joined {dateFmt.format(new Date(m.created_at))}
                  </p>
                </div>
                {editable ? (
                  <div className="flex flex-wrap items-start gap-2">
                    <ActionForm action={changeMemberRole} submitLabel="Update role" size="sm" variant="outline" resetOnSuccess={false} className="flex items-start">
                      <input type="hidden" name="membershipId" value={m.id} />
                      <label className="sr-only" htmlFor={`role-${m.id}`}>Role for {profile?.email}</label>
                      <select
                        id={`role-${m.id}`}
                        name="role"
                        defaultValue={m.role}
                        className="h-8 rounded-full border border-[var(--md-sys-color-outline)] bg-transparent px-3 text-[14px] text-[var(--md-sys-color-on-surface)]"
                      >
                        {assignable.map((r) => (
                          <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                        ))}
                      </select>
                    </ActionForm>
                    <ActionForm action={removeMember} submitLabel="Remove" size="sm" variant="ghost" pendingLabel="Removing…">
                      <input type="hidden" name="membershipId" value={m.id} />
                    </ActionForm>
                    <details className="text-sm">
                      <summary className="min-h-11 py-2 cursor-pointer text-[var(--md-sys-color-on-surface-variant)] text-[14px]">Reset 2FA</summary>
                      <ActionForm
                        action={resetMemberMfa}
                        submitLabel="Reset two-factor"
                        size="sm"
                        variant="outline"
                        confirmMessage="I have verified this person's identity outside coursefile.ai."
                        className="mt-2"
                      >
                        <input type="hidden" name="membershipId" value={m.id} />
                      </ActionForm>
                    </details>
                  </div>
                ) : (
                  <span className="inline-flex h-7 items-center rounded-full px-3 text-[12px] font-medium bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]">
                    {ROLE_LABELS[m.role]}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </Card>

      {manage && (
        <Card variant="outlined" className="p-6 grid gap-4">
          <div>
            <h2 className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">Invite a colleague</h2>
            <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)] mt-1">
              Creates a secure, single-use link for that email address. Send it through your usual channel; the person signs in or
              signs up with the same email to join.
            </p>
          </div>
          <InviteForm assignableRoles={assignable} mailEnabled={mailEnabled()} />
          {invitations && invitations.length > 0 && (
            <div className="grid gap-2">
              <h3 className="text-[14px] font-semibold text-[var(--md-sys-color-on-surface)]">Pending invitations</h3>
              <ul className="divide-y divide-[var(--md-sys-color-outline-variant)] rounded-xl border border-[var(--md-sys-color-outline-variant)]">
                {invitations.map((inv) => (
                  <li key={inv.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <span className="text-[14px] text-[var(--md-sys-color-on-surface)]">
                      {inv.email} · {ROLE_LABELS[inv.role as keyof typeof ROLE_LABELS] ?? inv.role} · expires {dateFmt.format(new Date(inv.expires_at))}
                    </span>
                    <ActionForm action={revokeInvitation} submitLabel="Revoke" size="xs" variant="ghost" pendingLabel="Revoking…">
                      <input type="hidden" name="id" value={inv.id} />
                    </ActionForm>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
