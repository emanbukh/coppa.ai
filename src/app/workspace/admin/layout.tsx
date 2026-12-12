import "server-only";
import { requireMembership } from "@/lib/auth/dal";
import { can } from "@/lib/rbac/roles";
import { notFound } from "next/navigation";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const membership = await requireMembership();
  if (!can(membership.role, "institution.manage")) notFound();
  return <>{children}</>;
}
