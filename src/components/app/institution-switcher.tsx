"use client";
import { useRef } from "react";
import { switchInstitution } from "@/lib/actions/institutions";
import type { ActiveMembership } from "@/lib/auth/dal";

export function InstitutionSwitcher({ memberships, activeId }: { memberships: ActiveMembership[]; activeId: string }) {
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <form ref={formRef} action={switchInstitution}>
      <label htmlFor="institutionId" className="sr-only">
        Institution
      </label>
      <select
        id="institutionId"
        name="institutionId"
        defaultValue={activeId}
        onChange={(e) => {
          if (e.target.value !== activeId) formRef.current?.requestSubmit();
        }}
        className="h-9 w-full rounded-lg border bg-background px-2 text-sm font-medium"
      >
        {memberships.map((m) => (
          <option key={m.institutionId} value={m.institutionId}>
            {m.institutionName}
          </option>
        ))}
      </select>
    </form>
  );
}
