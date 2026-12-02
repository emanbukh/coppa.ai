import Link from "next/link";
import { ArrowRight, FileCheck2, ShieldCheck, Workflow } from "lucide-react";
import { Logo } from "@/components/app/logo";
import { ThemeToggle } from "@/components/app/theme";
import { AgentAvatar } from "@/components/agents/agent-avatar";
import { buttonVariants } from "@/components/ui/button";
import { listAgents } from "@/lib/agents/registry";
import { LocaleSwitch } from "@/components/app/locale-switch";
import { themeLabels } from "@/lib/i18n/theme-labels";
import { getLocale } from "@/lib/i18n/server";
import { translator } from "@/lib/i18n/dictionaries";

export default async function Home() {
  const locale = await getLocale();
  const t = translator(locale);
  const PILLARS = [
    { icon: Workflow, title: t("landing.p1.title"), body: t("landing.p1.body") },
    { icon: ShieldCheck, title: t("landing.p2.title"), body: t("landing.p2.body") },
    { icon: FileCheck2, title: t("landing.p3.title"), body: t("landing.p3.body") },
  ];
  const agents = listAgents();
  return (
    <div className="flex flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Logo />
        <nav className="flex items-center gap-2">
          <LocaleSwitch locale={locale} />
          <ThemeToggle labels={themeLabels(t)} />
          <Link href="/login" className={buttonVariants({ variant: "ghost" })}>
            {t("nav.signIn")}
          </Link>
          <Link href="/signup" className={buttonVariants()}>
            {t("nav.getStarted")}
          </Link>
        </nav>
      </header>

      <main className="flex-1">
        <section className="mx-auto max-w-6xl px-4 pt-16 pb-20 text-center sm:px-6">
          <p className="mx-auto mb-5 w-fit rounded-full border bg-accent px-3 py-1 text-xs font-medium text-accent-foreground">
            {t("landing.eyebrow")}
          </p>
          <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
            {t("landing.title")}
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg text-pretty text-muted-foreground">
            {t("landing.lead")}
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/signup" className={buttonVariants({ size: "lg" })}>
              {t("landing.cta")} <ArrowRight data-icon="inline-end" aria-hidden />
            </Link>
            <Link href="/login" className={buttonVariants({ size: "lg", variant: "outline" })}>
              {t("nav.signIn")}
            </Link>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-4 px-4 pb-20 sm:grid-cols-3 sm:px-6">
          {PILLARS.map(({ icon: Icon, title, body }) => (
            <div key={title} className="rounded-2xl border bg-card p-6">
              <Icon className="mb-4 size-6 text-primary" aria-hidden />
              <h2 className="font-semibold">{title}</h2>
              <p className="mt-2 text-sm text-muted-foreground">{body}</p>
            </div>
          ))}
        </section>

        <section className="border-t bg-muted/40">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
            <h2 className="text-2xl font-semibold tracking-tight">{t("landing.agents.title")}</h2>
            <p className="mt-2 text-muted-foreground">{t("landing.agents.lead")}</p>
            <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {agents.map((agent) => (
                <li key={agent.id} className="flex gap-4 rounded-2xl border bg-card p-5">
                  <AgentAvatar agent={agent} />
                  <div>
                    <p className="font-semibold">{agent.codename}</p>
                    <p className="text-sm font-medium text-primary">{agent.title}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{agent.summary}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <footer className="border-t py-8 text-center text-sm text-muted-foreground">
        © {new Date().getFullYear()} coursefile.ai · {t("landing.footer")}
      </footer>
    </div>
  );
}
