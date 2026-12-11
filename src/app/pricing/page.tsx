import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/m3/icon";
import { Button } from "@/components/m3/button";
import { Logo } from "@/components/app/logo";

export const metadata: Metadata = {
  title: "Pricing — coursefile.ai",
  description: "Plans and pricing for coursefile.ai",
};

/* ------------------------------------------------------------------ */
/*  Pricing tier card                                                  */
/* ------------------------------------------------------------------ */
interface PricingTier {
  name: string;
  price: string;
  period: string;
  highlight: string;
  cta: string;
  ctaVariant: "filled" | "outlined";
  popular?: boolean;
}

function PricingCard({ tier }: { tier: PricingTier }) {
  return (
    <div
      className={`relative flex flex-col rounded-[28px] border p-6 ${
        tier.popular
          ? "border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-surface)]"
          : "border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)]"
      }`}
    >
      {tier.popular && (
        <span className="absolute -top-3 left-6 rounded-full bg-[var(--md-sys-color-primary)] px-3 py-1 text-xs font-medium text-[var(--md-sys-color-on-primary)]">
          Most popular
        </span>
      )}
      <h3 className="type-title-large font-semibold">{tier.name}</h3>
      <div className="mt-3 flex items-baseline gap-1">
        <span className="text-3xl font-bold text-[var(--md-sys-color-on-surface)]">
          {tier.price}
        </span>
        <span className="type-body-medium text-[var(--md-sys-color-on-surface-variant)]">
          {tier.period}
        </span>
      </div>
      <p className="mt-2 type-body-medium text-[var(--md-sys-color-on-surface-variant)]">
        {tier.highlight}
      </p>
      <div className="mt-6">
        <Button variant={tier.ctaVariant} href="/signup" className="w-full">
          {tier.cta}
        </Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Comparison table                                                   */
/* ------------------------------------------------------------------ */

interface FeatureRow {
  feature: string;
  free: string;
  basic: string;
  pro: string;
}

const FEATURES: FeatureRow[] = [
  { feature: "Free generations", free: "2", basic: "10", pro: "Unlimited" },
  { feature: "Documents per generation", free: "7", basic: "7", pro: "7" },
  { feature: "Quality target", free: "85%", basic: "90%", pro: "90%" },
  { feature: "Quality retries", free: "0", basic: "3", pro: "5" },
  { feature: "Academic references", free: "5", basic: "10", pro: "15" },
  { feature: "WhatsApp channel", free: "\u2014", basic: "\u2713", pro: "\u2713" },
  { feature: "Google Drive delivery", free: "\u2014", basic: "\u2713", pro: "\u2713" },
  { feature: "Web editor", free: "\u2713", basic: "\u2713", pro: "\u2713" },
  { feature: "MQA compliance scoring", free: "\u2713", basic: "\u2713", pro: "\u2713" },
  { feature: "CQI trigger analysis", free: "\u2713", basic: "\u2713", pro: "\u2713" },
  { feature: "Cross-document validation", free: "\u2014", basic: "\u2713", pro: "\u2713" },
];

function CellContent({ value }: { value: string }) {
  if (value === "\u2713") {
    return (
      <Icon
        name="check"
        size={18}
        className="mx-auto text-[var(--md-sys-color-primary)]"
        aria-label="Included"
      />
    );
  }
  if (value === "\u2014") {
    return (
      <span className="text-[var(--md-sys-color-on-surface-variant)]" aria-label="Not included">
        &mdash;
      </span>
    );
  }
  return <span>{value}</span>;
}

/* ------------------------------------------------------------------ */
/*  FAQ                                                                */
/* ------------------------------------------------------------------ */

const FAQS = [
  {
    q: "How does AI billing work?",
    a: "You connect your own OpenRouter account. AI usage is billed at OpenRouter's rates with zero markup from us.",
  },
  {
    q: "What's included in a generation?",
    a: "Each generation produces 7 MQA-quality documents from your Table 4: Table 4 Review, Textbook Outline, Lesson Plan, JSU Analysis, Assessment Plan, Teaching Activities, and CQI Report.",
  },
  {
    q: "Can I cancel anytime?",
    a: "Yes, subscriptions are monthly with no lock-in. Cancel anytime from your account settings.",
  },
  {
    q: "What payment methods are accepted?",
    a: "FPX (Malaysian online banking) and credit/debit cards via HitPay.",
  },
];

/* ------------------------------------------------------------------ */
/*  Tiers                                                              */
/* ------------------------------------------------------------------ */

const TIERS: PricingTier[] = [
  {
    name: "Free",
    price: "RM0",
    period: "/forever",
    highlight: "2 free generations to try it out.",
    cta: "Get started",
    ctaVariant: "outlined",
  },
  {
    name: "Basic",
    price: "RM9.90",
    period: "/month",
    popular: true,
    highlight: "10 generations per month with WhatsApp and Drive.",
    cta: "Start free trial",
    ctaVariant: "filled",
  },
  {
    name: "Pro",
    price: "RM29.90",
    period: "/month",
    highlight: "Unlimited generations with priority quality.",
    cta: "Start free trial",
    ctaVariant: "filled",
  },
];

/* ------------------------------------------------------------------ */
/*  Page                                                               */
/* ------------------------------------------------------------------ */

export default function PricingPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--md-sys-color-background)] text-[var(--md-sys-color-on-background)]">
      {/* Header */}
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Logo />
        <nav className="flex items-center gap-2">
          <Link
            href="/"
            className="inline-flex h-10 items-center px-3 text-sm font-medium text-[var(--md-sys-color-on-surface-variant)] transition-colors hover:text-[var(--md-sys-color-on-surface)]"
          >
            Home
          </Link>
          <Link
            href="/demo"
            className="inline-flex h-10 items-center px-3 text-sm font-medium text-[var(--md-sys-color-on-surface-variant)] transition-colors hover:text-[var(--md-sys-color-on-surface)]"
          >
            Demo
          </Link>
          <Button variant="filled" href="/signup">
            Get started
          </Button>
        </nav>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-4 pt-16 pb-10 text-center sm:px-6">
          <h1 className="type-headline-large mx-auto max-w-3xl text-balance sm:text-[3rem] sm:leading-[3.5rem]">
            Simple, transparent pricing
          </h1>
          <p className="mx-auto mt-4 max-w-2xl type-body-large text-[var(--md-sys-color-on-surface-variant)]">
            Start free with 2 generations. Upgrade when you need more capacity, WhatsApp
            delivery, or Google Drive integration.
          </p>
        </section>

        {/* Tier cards */}
        <section className="mx-auto max-w-4xl px-4 pb-16 sm:px-6">
          <div className="grid gap-6 sm:grid-cols-3">
            {TIERS.map((tier) => (
              <PricingCard key={tier.name} tier={tier} />
            ))}
          </div>
          <p className="mt-6 text-center type-body-small text-[var(--md-sys-color-on-surface-variant)]">
            AI usage billed separately via your OpenRouter account at their rates. No markup.
          </p>
        </section>

        {/* Comparison table */}
        <section className="bg-[var(--md-sys-color-surface-container-low)]">
          <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6">
            <h2 className="type-headline-small text-center font-semibold">Feature comparison</h2>
            <div className="mt-10 overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-[var(--md-sys-color-outline-variant)]">
                    <th className="pb-3 pr-4 type-label-large font-semibold">Feature</th>
                    <th className="pb-3 px-4 text-center type-label-large font-semibold">Free</th>
                    <th className="pb-3 px-4 text-center type-label-large font-semibold">Basic</th>
                    <th className="pb-3 pl-4 text-center type-label-large font-semibold">Pro</th>
                  </tr>
                </thead>
                <tbody>
                  {FEATURES.map((row) => (
                    <tr
                      key={row.feature}
                      className="border-b border-[var(--md-sys-color-outline-variant)]/50"
                    >
                      <td className="py-3 pr-4 type-body-medium text-[var(--md-sys-color-on-surface)]">
                        {row.feature}
                      </td>
                      <td className="py-3 px-4 text-center type-body-medium">
                        <CellContent value={row.free} />
                      </td>
                      <td className="py-3 px-4 text-center type-body-medium">
                        <CellContent value={row.basic} />
                      </td>
                      <td className="py-3 pl-4 text-center type-body-medium">
                        <CellContent value={row.pro} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
          <h2 className="type-headline-small text-center font-semibold">
            Frequently asked questions
          </h2>
          <dl className="mt-10 space-y-6">
            {FAQS.map((faq) => (
              <div
                key={faq.q}
                className="rounded-[16px] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] p-5"
              >
                <dt className="type-title-small font-semibold text-[var(--md-sys-color-on-surface)]">
                  {faq.q}
                </dt>
                <dd className="mt-2 type-body-medium text-[var(--md-sys-color-on-surface-variant)]">
                  {faq.a}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        {/* CTA */}
        <section className="bg-[var(--md-sys-color-surface-container-low)]">
          <div className="mx-auto max-w-6xl px-4 py-16 text-center sm:px-6">
            <h2 className="type-headline-small font-semibold">
              Ready to save weeks of coursefile work?
            </h2>
            <p className="mx-auto mt-3 max-w-xl type-body-large text-[var(--md-sys-color-on-surface-variant)]">
              Start free today. No credit card required.
            </p>
            <div className="mt-8">
              <Button variant="filled" href="/signup" icon="arrow_forward">
                Get started free
              </Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--md-sys-color-outline-variant)] py-6 text-center type-body-small text-[var(--md-sys-color-on-surface-variant)]">
        <nav className="mb-3 flex justify-center gap-4">
          <Link href="/" className="underline underline-offset-4">Home</Link>
          <Link href="/privacy" className="underline underline-offset-4">Privacy</Link>
          <Link href="/terms" className="underline underline-offset-4">Terms</Link>
        </nav>
        &copy; {new Date().getFullYear()} coursefile.ai &middot; Built for Malaysian higher
        education institutions
      </footer>
    </div>
  );
}
