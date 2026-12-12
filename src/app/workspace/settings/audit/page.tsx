import type { Metadata } from "next";
import { requireMembership } from "@/lib/auth/dal";
import { can } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Audit log" };
const dateFmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "medium", timeZone: "UTC" });

export default async function AuditPage() {
  const membership = await requireMembership();
  if (!can(membership.role, "audit.read")) {
    return (
      <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
        Only owners, administrators and QA officers can view the audit log.
      </p>
    );
  }
  const supabase = await createClient();
  const { data: logs, error } = await supabase
    .from("audit_logs")
    .select("id, action, entity_type, entity_id, details, created_at, actor_id")
    .eq("institution_id", membership.institutionId)
    .order("created_at", { ascending: false })
    .limit(200);
  const actorIds = [...new Set((logs ?? []).map((l) => l.actor_id).filter((v): v is string => Boolean(v)))];
  const { data: profiles } = actorIds.length
    ? await supabase.from("profiles").select("id, full_name, email").in("id", actorIds)
    : { data: [] as { id: string; full_name: string | null; email: string | null }[] };
  const who = new Map((profiles ?? []).map((p) => [p.id, p.full_name ?? p.email ?? "Member"]));

  if (error) {
    return <p role="alert" className="text-[14px] text-[var(--md-sys-color-error)]">Could not load the audit log.</p>;
  }
  if (!logs || logs.length === 0) {
    return <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">No audit events yet.</p>;
  }

  return (
    <div className="grid gap-6 max-w-5xl">
      <div>
        <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">Audit log</h1>
        <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)]">
          Most recent 200 audit events for {membership.institutionName}.
        </p>
      </div>

      <div className="overflow-x-auto rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-lowest)]">
        <table className="w-full text-[14px]">
          <caption className="sr-only">Most recent 200 audit events</caption>
          <thead className="border-b border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container)] text-left text-[var(--md-sys-color-on-surface-variant)]">
            <tr>
              <th className="px-4 py-3 font-medium">When (UTC)</th>
              <th className="px-4 py-3 font-medium">Who</th>
              <th className="px-4 py-3 font-medium">Action</th>
              <th className="px-4 py-3 font-medium">Entity</th>
              <th className="px-4 py-3 font-medium">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--md-sys-color-outline-variant)]">
            {logs.map((l) => (
              <tr key={l.id} className="align-top hover:bg-[var(--md-sys-color-surface-container-high)]">
                <td className="px-4 py-3 whitespace-nowrap text-[var(--md-sys-color-on-surface-variant)]">
                  {dateFmt.format(new Date(l.created_at))}
                </td>
                <td className="px-4 py-3 text-[var(--md-sys-color-on-surface)]">
                  {l.actor_id ? (who.get(l.actor_id) ?? "Former member") : "System"}
                </td>
                <td className="px-4 py-3">
                  <code className="text-[12px] text-[var(--md-sys-color-on-surface)]">{l.action}</code>
                </td>
                <td className="px-4 py-3 text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                  {l.entity_type}{l.entity_id ? ` · ${l.entity_id.slice(0, 8)}` : ""}
                </td>
                <td className="px-4 py-3 text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                  {l.details && typeof l.details === "object" && Object.keys(l.details).length > 0 ? (
                    <dl className="grid gap-0.5">
                      {Object.entries(l.details as Record<string, unknown>).map(([k, v]) => (
                        <div key={k} className="flex gap-1.5">
                          <dt className="font-medium text-[var(--md-sys-color-on-surface)] shrink-0">{k}:</dt>
                          <dd className="break-all">{typeof v === "object" ? JSON.stringify(v) : String(v)}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
