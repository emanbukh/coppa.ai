import "server-only";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth/dal";
import { Logo } from "@/components/app/logo";
import { Button } from "@/components/m3";

export const metadata: Metadata = { title: "Claim Workspace", robots: { index: false } };

// ---------------------------------------------------------------------------
// Shared layout wrapper
// ---------------------------------------------------------------------------

function ClaimLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-[var(--md-sys-color-surface)] px-4 py-12">
      <Logo />
      <div className="w-full max-w-sm rounded-[16px] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-lowest)] p-8">
        {children}
      </div>
    </main>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default async function ClaimPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  // Service client bypasses RLS — the visitor is unauthenticated at this point.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const service = createServiceClient() as any;

  // 1. Validate token
  const { data: row } = await service
    .from("whatsapp_claim_tokens")
    .select("id, institution_id, phone, claimed_at, expires_at")
    .eq("token", token)
    .maybeSingle();

  if (!row) {
    return (
      <ClaimLayout>
        <h1 className="mb-2 text-[22px] font-semibold leading-[28px] text-[var(--md-sys-color-on-surface)]">
          Invalid link
        </h1>
        <p className="text-sm text-[var(--md-sys-color-on-surface-variant)]">
          This link is not valid. Please check the message and try again.
        </p>
      </ClaimLayout>
    );
  }

  if (row.claimed_at) {
    return (
      <ClaimLayout>
        <h1 className="mb-2 text-[22px] font-semibold leading-[28px] text-[var(--md-sys-color-on-surface)]">
          Already claimed
        </h1>
        <p className="mb-6 text-sm text-[var(--md-sys-color-on-surface-variant)]">
          This workspace has been claimed. Sign in to access it.
        </p>
        <Button href="/login" variant="filled" className="w-full justify-center">
          Sign in
        </Button>
      </ClaimLayout>
    );
  }

  if (new Date(row.expires_at as string) < new Date()) {
    return (
      <ClaimLayout>
        <h1 className="mb-2 text-[22px] font-semibold leading-[28px] text-[var(--md-sys-color-on-surface)]">
          Link expired
        </h1>
        <p className="text-sm text-[var(--md-sys-color-on-surface-variant)]">
          This link has expired. Sign up at{" "}
          <a href="https://coursefile.ai" className="text-[var(--md-sys-color-primary)] underline">
            coursefile.ai
          </a>{" "}
          to create a new workspace.
        </p>
      </ClaimLayout>
    );
  }

  // 2. Fetch institution name for display
  const { data: institution } = await service
    .from("institutions")
    .select("name")
    .eq("id", row.institution_id)
    .single();

  const institutionName = (institution as { name: string } | null)?.name ?? "Your institution";

  // 3. Check auth
  const user = await getCurrentUser();

  if (user) {
    // Auto-join: insert membership, link contact, mark token claimed.

    // Insert membership (ignore conflict — user may already be a member).
    await service.from("memberships").upsert(
      { user_id: user.id, institution_id: row.institution_id as string, role: "owner" },
      { onConflict: "user_id,institution_id", ignoreDuplicates: true },
    );

    // Link the WhatsApp contact to this user.
    await service
      .from("whatsapp_contacts")
      .update({ user_id: user.id })
      .eq("institution_id", row.institution_id as string)
      .eq("phone", row.phone as string);

    // Mark token claimed.
    await service
      .from("whatsapp_claim_tokens")
      .update({ claimed_at: new Date().toISOString() })
      .eq("id", row.id as string);

    redirect("/workspace");
  }

  // 4. Not logged in — show sign-up / sign-in prompt.
  const redirectParam = encodeURIComponent(`/claim/${token}`);

  return (
    <ClaimLayout>
      <div className="mb-6 flex flex-col gap-1">
        <h1 className="text-[22px] font-semibold leading-[28px] text-[var(--md-sys-color-on-surface)]">
          Claim your workspace
        </h1>
        <p className="text-sm text-[var(--md-sys-color-on-surface-variant)]">
          Your workspace was created via WhatsApp.
        </p>
      </div>

      <div className="mb-6 rounded-[12px] bg-[var(--md-sys-color-secondary-container)] px-4 py-3">
        <p className="text-sm font-medium text-[var(--md-sys-color-on-secondary-container)]">
          {institutionName}
        </p>
      </div>

      <p className="mb-6 text-sm text-[var(--md-sys-color-on-surface-variant)]">
        Sign up or sign in to access your workspace on the web.
      </p>

      <div className="flex flex-col gap-3">
        <Button href={`/signup?next=${redirectParam}`} variant="filled" className="w-full justify-center">
          Sign up
        </Button>
        <Button href={`/login?next=${redirectParam}`} variant="outlined" className="w-full justify-center">
          Sign in
        </Button>
      </div>
    </ClaimLayout>
  );
}
