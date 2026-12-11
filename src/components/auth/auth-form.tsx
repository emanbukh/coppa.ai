"use client";
import { useActionState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signIn, signUp, type FormState } from "@/lib/actions/auth";
import { useHydrated } from "@/lib/use-hydrated";

export interface AuthLabels {
  fullName: string;
  email: string;
  password: string;
  wait: string;
  signInButton: string;
  createButton: string;
  newHere: string;
  createLink: string;
  haveAccount: string;
  signInLink: string;
  googleButton: string;
  orContinue: string;
  phone: string;
}

export function AuthForm({ mode, next, labels: l }: { mode: "login" | "signup"; next?: string; labels: AuthLabels }) {
  const [state, action, pending] = useActionState<FormState, FormData>(mode === "login" ? signIn : signUp, {});
  const hydrated = useHydrated();

  const handleGoogleSignIn = async () => {
    const { createClient } = await import("@/lib/supabase/client");
    const supabase = createClient();
    // NEXT_PUBLIC_SUPABASE_URL is already coursefile.ai/supabase — SDK builds the correct URL
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback${next ? `?next=${encodeURIComponent(next)}` : ""}`,
      },
    });
  };

  return (
    <div className="grid gap-4">
      <Button type="button" variant="outline" size="lg" onClick={handleGoogleSignIn} className="w-full">
        <svg className="size-4 mr-2" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
          <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
          <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
          <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
        </svg>
        {l.googleButton}
      </Button>

      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <span className="w-full border-t" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-background px-2 text-muted-foreground">{l.orContinue}</span>
        </div>
      </div>

      <form action={action} className="grid gap-4">
        {mode === "signup" && (
          <div className="grid gap-2">
            <Label htmlFor="fullName">{l.fullName}</Label>
            <Input id="fullName" name="fullName" autoComplete="name" minLength={2} required />
          </div>
        )}
        {mode === "signup" && (
          <div className="grid gap-2">
            <Label htmlFor="phone">{l.phone}</Label>
            <Input id="phone" name="phone" type="tel" autoComplete="tel" placeholder="+60123456789" />
          </div>
        )}
        <div className="grid gap-2">
          <Label htmlFor="email">{l.email}</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="password">{l.password}</Label>
          <Input
            id="password"
            name="password"
            type="password"
            minLength={8}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            required
          />
        </div>
        {next && <input type="hidden" name="next" value={next} />}
        {state.error && (
          <p role="alert" className="text-sm text-destructive">
            {state.error}
          </p>
        )}
        {state.message && (
          <p role="status" className="text-sm text-primary">
            {state.message}
          </p>
        )}
        <Button type="submit" size="lg" disabled={pending || !hydrated}>
          {pending ? l.wait : mode === "login" ? l.signInButton : l.createButton}
        </Button>
        <p className="text-center text-sm text-muted-foreground">
          {mode === "login" ? (
            <>
              {l.newHere}{" "}
              <Link
                className="font-medium text-primary underline-offset-4 hover:underline"
                href={next ? `/signup?next=${encodeURIComponent(next)}` : "/signup"}
              >
                {l.createLink}
              </Link>
            </>
          ) : (
            <>
              {l.haveAccount}{" "}
              <Link
                className="font-medium text-primary underline-offset-4 hover:underline"
                href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"}
              >
                {l.signInLink}
              </Link>
            </>
          )}
        </p>
      </form>
    </div>
  );
}
