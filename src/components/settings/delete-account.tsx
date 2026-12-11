"use client";
import { ActionForm } from "@/components/app/action-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deleteMyAccount } from "@/lib/actions/account";

export function DeleteAccount({ confirmation }: { confirmation: string }) {
  return (
    <ActionForm action={deleteMyAccount} submitLabel="Delete my account" variant="destructive" pendingLabel="Deleting…" resetOnSuccess={false} ariaLabel="Delete account" confirmMessage="I understand this action is permanent and cannot be undone">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="del-password">Password</Label>
          <Input id="del-password" name="password" type="password" autoComplete="current-password" required />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="del-confirm">Type “{confirmation}”</Label>
          <Input id="del-confirm" name="confirmation" required autoComplete="off" />
        </div>
      </div>
    </ActionForm>
  );
}
