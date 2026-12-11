"use client";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createInstitution } from "@/lib/actions/institutions";
import type { FormState } from "@/lib/actions/auth";
import { useHydrated } from "@/lib/use-hydrated";

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64);
}

export function OnboardingForm({ labels: l }: { labels: { name: string; slug: string; slugHint: string; create: string; creating: string } }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createInstitution, {});
  const hydrated = useHydrated();
  const [slug, setSlug] = useState("");
  const [touched, setTouched] = useState(false);
  return (
    <form action={action} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="name">{l.name}</Label>
        <Input
          id="name"
          name="name"
          required
          minLength={2}
          onChange={(e) => {
            if (!touched) setSlug(slugify(e.target.value));
          }}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="slug">{l.slug}</Label>
        <Input
          id="slug"
          name="slug"
          required
          value={slug}
          pattern="[a-z0-9]+(-[a-z0-9]+)*"
          onChange={(e) => {
            setTouched(true);
            setSlug(e.target.value);
          }}
        />
        <p className="text-xs text-muted-foreground">{l.slugHint}</p>
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" size="lg" disabled={pending || !hydrated}>
        {pending ? l.creating : l.create}
      </Button>
    </form>
  );
}
