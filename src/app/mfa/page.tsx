import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/app/action-form";
import { Logo } from "@/components/app/logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signOut } from "@/lib/actions/auth";
import { verifyChallenge } from "@/lib/actions/mfa";
import { getAssurance, requireUserPendingMfa } from "@/lib/auth/dal";
import { safeRedirectPath } from "@/lib/http/safe-redirect";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Two-factor verification" };

export default async function MfaPage({ searchParams }: PageProps<"/mfa">) {
  await requireUserPendingMfa();
  const sp = await searchParams;
  const next = safeRedirectPath(sp.next);
  const assurance = await getAssurance();
  if (assurance.current === "aal2" || assurance.next !== "aal2") redirect(next);
  const supabase = await createClient();
  const { data } = await supabase.auth.mfa.listFactors();
  const factor = (data?.totp ?? []).find((f) => f.status === "verified");
  if (!factor) redirect(next);

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 bg-muted/40 px-4 py-12">
      <Logo />
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl">Two-factor verification</CardTitle>
          <CardDescription>Enter the 6-digit code from your authenticator app.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <ActionForm action={verifyChallenge} submitLabel="Verify" pendingLabel="Verifying…" resetOnSuccess={false} ariaLabel="Verify code">
            <input type="hidden" name="factorId" value={factor.id} />
            <input type="hidden" name="next" value={next} />
            <Label htmlFor="challenge-code">Code</Label>
            <Input id="challenge-code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required autoFocus />
          </ActionForm>
          <form action={signOut}>
            <Button type="submit" variant="ghost" size="sm">Use a different account</Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
