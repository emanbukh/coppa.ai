import type { ReactNode } from "react";
import { Logo } from "@/components/app/logo";
import { SetupNotice } from "@/components/app/setup-notice";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isSupabaseConfigured } from "@/lib/env";

export function AuthShell({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <main className="flex flex-1 min-h-screen">
      {/* Left brand panel — hidden on small screens */}
      <div
        className="hidden lg:flex lg:w-[480px] xl:w-[520px] flex-col justify-between p-12 shrink-0"
        style={{ background: "var(--md-sys-color-primary)" }}
      >
        <div>
          {/* Logo in white tint */}
          <div className="text-[var(--md-sys-color-on-primary)]">
            <Logo />
          </div>
        </div>

        <div className="flex flex-col gap-6">
          <p className="text-[2.25rem] leading-[2.75rem] font-semibold text-[var(--md-sys-color-on-primary)]">
            Generate 7 MQA-quality coursefiles in minutes
          </p>
          <p className="text-[1rem] leading-[1.5rem] text-[var(--md-sys-color-on-primary)] opacity-80">
            Upload your Table 4. Get Table 4 Review, Lesson Plan, JSU Analysis, Assessment Plan, and more — all scored against MQA COPPA standards.
          </p>

          {/* Testimonial */}
          <div
            className="rounded-[20px] p-5"
            style={{ background: "rgba(255,255,255,0.12)" }}
          >
            <p className="text-[0.9375rem] leading-[1.5rem] text-[var(--md-sys-color-on-primary)] italic">
              &ldquo;coursefile.ai saved me 2 weeks of manual work. The generated documents scored higher than what I prepared manually.&rdquo;
            </p>
            <div className="mt-4 flex items-center gap-3">
              <div
                className="size-9 rounded-full flex items-center justify-center text-sm font-semibold"
                style={{ background: "rgba(255,255,255,0.25)", color: "var(--md-sys-color-on-primary)" }}
              >
                FN
              </div>
              <div>
                <p className="text-sm font-semibold text-[var(--md-sys-color-on-primary)]">Dr. Farah Nadia</p>
                <p className="text-xs text-[var(--md-sys-color-on-primary)] opacity-70">Senior Lecturer, Faculty of Business</p>
              </div>
            </div>
          </div>
        </div>

        <p className="text-xs text-[var(--md-sys-color-on-primary)] opacity-50">
          Built for Malaysian higher education institutions
        </p>
      </div>

      {/* Right form panel */}
      <div className="flex flex-1 flex-col items-center justify-center gap-6 bg-[var(--md-sys-color-background)] px-4 py-12">
        {/* Logo visible only on mobile where brand panel is hidden */}
        <div className="lg:hidden">
          <Logo />
        </div>
        <Card className="w-full max-w-sm max-w-[calc(100vw-2rem)]">
          <CardHeader>
            <CardTitle>
              <h1 className="text-xl">{title}</h1>
            </CardTitle>
            <CardDescription>{description}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {!isSupabaseConfigured() && <SetupNotice />}
            {children}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
