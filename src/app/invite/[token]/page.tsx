import type { Metadata } from "next";
import { ActionForm } from "@/components/app/action-form";
import { Logo } from "@/components/app/logo";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { acceptInvitation } from "@/lib/actions/members";
import { getCurrentUser } from "@/lib/auth/dal";

export const metadata: Metadata = { title: "Join institution", robots: { index: false } };

export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const user = await getCurrentUser();
  const next = encodeURIComponent(`/invite/${token}`);
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 bg-muted/40 px-4 py-12">
      <Logo />
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>
            <h1 className="text-xl">You have been invited</h1>
          </CardTitle>
          <CardDescription>Join your colleagues&apos; coursefile.ai workspace.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          {user ? (
            <>
              <p className="text-sm text-muted-foreground">Signed in as {user.email}. The invitation must have been sent to this email.</p>
              <ActionForm action={acceptInvitation} submitLabel="Accept invitation" pendingLabel="Joining…">
                <input type="hidden" name="token" value={token} />
              </ActionForm>
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">Sign in or create an account with the email address the invitation was sent to.</p>
              <a href={`/login?next=${next}`} className={buttonVariants()}>Sign in</a>
              <a href={`/signup?next=${next}`} className={buttonVariants({ variant: "outline" })}>Create account</a>
            </>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
