import Link from "next/link";
import { Icon } from "@/components/m3/icon";
import { Button } from "@/components/m3/button";
import { Logo } from "@/components/app/logo";
import { ThemeToggle } from "@/components/app/theme";
import { LocaleSwitch } from "@/components/app/locale-switch";
import { themeLabels } from "@/lib/i18n/theme-labels";
import { getLocale } from "@/lib/i18n/server";
import { translator } from "@/lib/i18n/dictionaries";

/* ------------------------------------------------------------------ */
/*  Testimonial card — reusable component (Item 3)                     */
/*  SAMPLE TESTIMONIALS: Replace with real testimonials when available */
/* ------------------------------------------------------------------ */
function TestimonialCard({ quote, name, title }: { quote: string; name: string; title: string }) {
  const initials = name
    .split(" ")
    .filter((w) => /^[A-Z]/.test(w))
    .map((w) => w[0])
    .join("")
    .slice(0, 2);

  return (
    <div className="rounded-[28px] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] p-6">
      <Icon
        name="format_quote"
        size={24}
        className="mb-3 text-[var(--md-sys-color-primary)]"
        aria-hidden
      />
      <p className="type-body-medium text-[var(--md-sys-color-on-surface)]">{quote}</p>
      <div className="mt-5 flex items-center gap-3">
        <div className="flex size-10 items-center justify-center rounded-full bg-[var(--md-sys-color-primary-container)] text-sm font-medium text-[var(--md-sys-color-on-primary-container)]">
          {initials}
        </div>
        <div>
          <p className="type-label-large font-semibold text-[var(--md-sys-color-on-surface)]">
            {name}
          </p>
          <p className="type-body-small text-[var(--md-sys-color-on-surface-variant)]">{title}</p>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Pricing tier card                                                  */
/* ------------------------------------------------------------------ */
interface PricingTier {
  name: string;
  price: string;
  period: string;
  features: string[];
  cta: string;
  ctaVariant: "filled" | "outlined";
  popular?: boolean;
}

function PricingCard({ tier }: { tier: PricingTier }) {
  return (
    <div
      className={`relative flex flex-col rounded-[28px] border p-6 ${
        tier.popular
          ? "border-2 border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary-container)]"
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
      <ul className="mt-6 flex flex-1 flex-col gap-2.5">
        {tier.features.map((f) => (
          <li key={f} className="flex items-start gap-2 type-body-medium text-[var(--md-sys-color-on-surface-variant)]">
            <Icon name="check" size={18} className="mt-0.5 shrink-0 text-[var(--md-sys-color-primary)]" aria-hidden />
            {f}
          </li>
        ))}
      </ul>
      <div className="mt-6">
        <Button variant={tier.ctaVariant} href="/signup" className="w-full">
          {tier.cta}
        </Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Static data                                                        */
/* ------------------------------------------------------------------ */

const STATS = [
  { value: "7", label: "Documents" },
  { value: "MQA COPPA", label: "Aligned" },
];

const STEPS = [
  {
    icon: "upload_file",
    title: "Upload",
    desc: "Drop your Table 4 (PDF, Word, or Excel). Our AI extracts CLOs, assessments, SLT, and topics automatically.",
  },
  {
    icon: "auto_awesome",
    title: "Generate",
    desc: "7 MQA-quality documents generated with standards-aware AI. Each scored against 44 COPPA clauses.",
  },
  {
    icon: "download",
    title: "Download",
    desc: "Get professional DOCX and PDF files delivered to your Google Drive or download directly.",
  },
];

/* SAMPLE TESTIMONIALS — replace with real testimonials when available */
const TESTIMONIALS = [
  {
    quote:
      "coursefile.ai saved me 2 weeks of manual work. The generated documents scored higher than what I prepared manually.",
    name: "Dr. Farah Nadia",
    title: "Senior Lecturer, Faculty of Business",
  },
  {
    quote:
      "The MQA compliance checks caught issues I would have missed. Essential for our accreditation preparation.",
    name: "Prof. Ahmad Razif",
    title: "Programme Leader, MBA",
  },
  {
    quote:
      "We used to spend days cross-checking 7 documents for consistency. Now it's done in minutes with better accuracy.",
    name: "Pn. Siti Aminah",
    title: "QA Officer",
  },
];

const PRICING_TIERS: PricingTier[] = [
  {
    name: "Free",
    price: "RM0",
    period: "/forever",
    features: [
      "2 free generations",
      "7 documents per generation",
      "Web workspace",
      "MQA compliance scoring",
      "CQI trigger analysis",
    ],
    cta: "Get started",
    ctaVariant: "outlined",
  },
  {
    name: "Basic",
    price: "RM9.90",
    period: "/month",
    popular: true,
    features: [
      "10 generations per month",
      "WhatsApp channel",
      "Google Drive delivery",
      "Quality retries (up to 3)",
      "10 academic references",
      "Cross-document validation",
    ],
    cta: "Start free trial",
    ctaVariant: "filled",
  },
  {
    name: "Pro",
    price: "RM29.90",
    period: "/month",
    features: [
      "Unlimited generations",
      "Priority quality (90% target)",
      "Quality retries (up to 5)",
      "Up to 15 references",
      "WhatsApp + Drive + Web",
      "Cross-document validation",
    ],
    cta: "Start free trial",
    ctaVariant: "filled",
  },
];

/* ------------------------------------------------------------------ */
/*  Page                                                               */
/* ------------------------------------------------------------------ */

export default async function Home() {
  const locale = await getLocale();
  const t = translator(locale);

  return (
    <div className="flex flex-1 flex-col bg-[var(--md-sys-color-background)] text-[var(--md-sys-color-on-background)]">
      {/* Header */}
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Logo />
        <nav className="flex items-center gap-2">
          <Link
            href="/pricing"
            className="hidden sm:inline-flex h-10 items-center px-3 text-sm font-medium text-[var(--md-sys-color-on-surface-variant)] transition-colors hover:text-[var(--md-sys-color-on-surface)]"
          >
            Pricing
          </Link>
          <Link
            href="/demo"
            className="hidden sm:inline-flex h-10 items-center px-3 text-sm font-medium text-[var(--md-sys-color-on-surface-variant)] transition-colors hover:text-[var(--md-sys-color-on-surface)]"
          >
            Demo
          </Link>
          <LocaleSwitch locale={locale} />
          <ThemeToggle labels={themeLabels(t)} />
          <Link
            href="/login"
            className="inline-flex h-10 items-center rounded-[20px] px-6 text-sm font-medium text-[var(--md-sys-color-primary)] transition-colors hover:bg-[var(--md-sys-color-primary-container)]/30"
          >
            {t("nav.signIn")}
          </Link>
          <Button variant="filled" href="/signup">
            {t("nav.getStarted")}
          </Button>
        </nav>
      </header>

      <main className="flex-1">
        {/* ============ Hero ============ */}
        <section className="mx-auto max-w-6xl px-4 pt-20 pb-16 text-center sm:px-6">
          <p className="mx-auto mb-5 w-fit rounded-full bg-[var(--md-sys-color-secondary-container)] px-3 py-1 text-xs font-medium text-[var(--md-sys-color-on-secondary-container)]">
            AI Coursefile Generation
          </p>
          <h1 className="type-headline-large mx-auto max-w-3xl text-balance sm:text-[3.5rem] sm:leading-[4rem]">
            Generate 7 MQA-quality coursefiles in minutes
          </h1>
          <p className="mx-auto mt-6 max-w-2xl type-body-large text-pretty text-[var(--md-sys-color-on-surface-variant)]">
            Upload your Table 4. Get Table 4 Review, Textbook Outline, Lesson Plan, JSU Analysis,
            Assessment Plan, Teaching Activities, and CQI Report — all scored against MQA COPPA
            standards.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button variant="filled" href="/signup" icon="arrow_forward">
              Try it free
            </Button>
            <Button variant="outlined" href="#how-it-works">
              See how it works
            </Button>
          </div>

          {/* Stats row */}
          <div className="mt-14 flex flex-wrap justify-center gap-6 sm:gap-10">
            {STATS.map((s) => (
              <div key={s.label} className="text-center">
                <p className="text-2xl font-bold text-[var(--md-sys-color-primary)]">{s.value}</p>
                <p className="type-body-small text-[var(--md-sys-color-on-surface-variant)]">
                  {s.label}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* ============ How it works ============ */}
        <section
          id="how-it-works"
          className="bg-[var(--md-sys-color-surface-container-low)]"
        >
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
            <h2 className="type-headline-small text-center font-semibold">How it works</h2>
            <p className="mt-2 text-center type-body-large text-[var(--md-sys-color-on-surface-variant)]">
              Three steps from Table 4 to 7 MQA-quality documents
            </p>
            <div className="mt-12 grid gap-6 sm:grid-cols-3">
              {STEPS.map((step, i) => (
                <div
                  key={step.title}
                  className="rounded-[28px] bg-[var(--md-sys-color-surface-container)] p-6"
                >
                  <div className="mb-4 flex items-center gap-3">
                    <div className="flex size-10 items-center justify-center rounded-full bg-[var(--md-sys-color-primary)]">
                      <span className="text-sm font-bold text-[var(--md-sys-color-on-primary)]">
                        {i + 1}
                      </span>
                    </div>
                    <Icon
                      name={step.icon}
                      size={24}
                      className="text-[var(--md-sys-color-primary)]"
                      aria-hidden
                    />
                  </div>
                  <h3 className="type-title-medium font-semibold">{step.title}</h3>
                  <p className="mt-2 type-body-medium text-[var(--md-sys-color-on-surface-variant)]">
                    {step.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ============ Testimonials ============ */}
        <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <h2 className="type-headline-small text-center font-semibold">
            Trusted by Malaysian academics
          </h2>
          <p className="mt-2 text-center type-body-large text-[var(--md-sys-color-on-surface-variant)]">
            Hear from lecturers and QA officers who use coursefile.ai
          </p>
          {/* SAMPLE TESTIMONIALS — replace with real testimonials when available */}
          <div className="mt-10 grid gap-6 sm:grid-cols-3">
            {TESTIMONIALS.map((t) => (
              <TestimonialCard key={t.name} {...t} />
            ))}
          </div>
        </section>

        {/* ============ Pricing ============ */}
        <section className="bg-[var(--md-sys-color-surface-container-low)]">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
            <h2 className="type-headline-small text-center font-semibold">
              Simple, transparent pricing
            </h2>
            <p className="mt-2 text-center type-body-large text-[var(--md-sys-color-on-surface-variant)]">
              Start free. Upgrade when you need more.
            </p>
            <div className="mt-10 grid gap-6 sm:grid-cols-3">
              {PRICING_TIERS.map((tier) => (
                <PricingCard key={tier.name} tier={tier} />
              ))}
            </div>
            <p className="mt-6 text-center type-body-small text-[var(--md-sys-color-on-surface-variant)]">
              AI usage billed separately via your OpenRouter account at their rates. No markup.
            </p>
          </div>
        </section>

        {/* ============ CTA ============ */}
        <section className="mx-auto max-w-6xl px-4 py-20 text-center sm:px-6">
          <h2 className="type-headline-medium font-semibold">
            Ready to generate your coursefiles?
          </h2>
          <p className="mx-auto mt-4 max-w-xl type-body-large text-[var(--md-sys-color-on-surface-variant)]">
            Join Malaysian academics who save weeks of manual coursefile preparation with AI-powered,
            MQA-compliant document generation.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button variant="filled" href="/signup" icon="arrow_forward">
              Try it free
            </Button>
          </div>
        </section>
      </main>

      {/* ============ Footer ============ */}
      <footer className="border-t border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-lowest)]">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
          <div className="flex flex-col items-center gap-6 sm:flex-row sm:justify-between">
            <div className="text-center sm:text-left">
              <Logo />
              <p className="mt-2 type-body-small text-[var(--md-sys-color-on-surface-variant)]">
                Built for Malaysian higher education institutions
              </p>
            </div>
            <nav className="flex flex-wrap justify-center gap-4 type-body-small text-[var(--md-sys-color-on-surface-variant)]">
              <Link href="/pricing" className="underline underline-offset-4">
                Pricing
              </Link>
              <Link href="/demo" className="underline underline-offset-4">
                Demo
              </Link>
              <Link href="/privacy" className="underline underline-offset-4">
                Privacy
              </Link>
              <Link href="/terms" className="underline underline-offset-4">
                Terms
              </Link>
              <Link href="/help" className="underline underline-offset-4">
                Help
              </Link>
            </nav>
          </div>

          <p className="mt-8 text-center type-body-small text-[var(--md-sys-color-on-surface-variant)]">
            &copy; {new Date().getFullYear()} coursefile.ai &middot; {t("landing.footer")}
          </p>
        </div>
      </footer>
    </div>
  );
}
