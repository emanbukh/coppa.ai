"use client";
import { Button } from "@/components/ui/button";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="text-muted-foreground">{error.digest ? `Reference: ${error.digest}` : "An unexpected error occurred."}</p>
      <div className="flex gap-3">
        <Button onClick={reset}>Try again</Button>
        <a href="/" className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md border px-2.5 text-sm font-medium">Go home</a>
      </div>
    </main>
  );
}
