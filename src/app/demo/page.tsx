import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/m3/icon";
import { Button } from "@/components/m3/button";
import { ScoreRing } from "@/components/m3/score-ring";
import { Logo } from "@/components/app/logo";

export const metadata: Metadata = {
  title: "Demo — coursefile.ai",
  description: "See coursefile.ai in action with a real MBA1123 generation",
};

/* ------------------------------------------------------------------ */
/*  Demo sample data — MBA1123 Accounting and Finance                  */
/* ------------------------------------------------------------------ */

const SAMPLE_COURSE = {
  code: "MBA1123",
  name: "Accounting and Finance",
  programme: "Master of Business Administration",
};

const SAMPLE_DOCUMENTS = [
  { title: "Table 4 Review", icon: "assignment_turned_in", score: 94, file: "1_Table_4_Improvement.docx" },
  { title: "Textbook Outline", icon: "menu_book", score: 87, file: "2_Textbook_EBook.docx" },
  { title: "Lesson Plan", icon: "calendar_today", score: 83, file: "3_Lesson_Plan_Course_Outline.docx" },
  { title: "JSU & CLO-PLO Analysis", icon: "account_tree", score: 91, file: "4_JSU_CLOPLO_Analysis.docx" },
  { title: "Assessment Plan", icon: "check_box", score: 90, file: "5_Course_Assessment_Plan.docx" },
  { title: "Teaching Activities", icon: "group", score: 87, file: "6_Teaching_Activities.docx" },
  { title: "CQI Report", icon: "trending_up", score: 85, file: "7_CQI_Report.docx" },
];

const AVG_SCORE = Math.round(
  SAMPLE_DOCUMENTS.reduce((sum, d) => sum + d.score, 0) / SAMPLE_DOCUMENTS.length,
);

export default function DemoPage() {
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
          <Button variant="filled" href="/signup">
            Get started
          </Button>
        </nav>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-4 pt-16 pb-10 text-center sm:px-6">
          <p className="mx-auto mb-5 w-fit rounded-full bg-[var(--md-sys-color-secondary-container)] px-3 py-1 text-xs font-medium text-[var(--md-sys-color-on-secondary-container)]">
            Sample Output
          </p>
          <h1 className="type-headline-large mx-auto max-w-3xl text-balance sm:text-[3rem] sm:leading-[3.5rem]">
            See coursefile.ai in action
          </h1>
          <p className="mx-auto mt-4 max-w-2xl type-body-large text-[var(--md-sys-color-on-surface-variant)]">
            Here is a real generation for <strong>{SAMPLE_COURSE.code} {SAMPLE_COURSE.name}</strong> ({SAMPLE_COURSE.programme}).
            Seven MQA-quality documents generated from a single Table 4 upload.
          </p>
        </section>

        {/* Overall score */}
        <section className="mx-auto max-w-6xl px-4 pb-6 sm:px-6">
          <div className="mx-auto flex max-w-sm items-center justify-center gap-5 rounded-[28px] bg-[var(--md-sys-color-surface-container)] p-6">
            <ScoreRing score={AVG_SCORE} size={72} />
            <div>
              <p className="type-title-large font-semibold">Average quality score</p>
              <p className="type-body-medium text-[var(--md-sys-color-on-surface-variant)]">
                {AVG_SCORE}/100 across all 7 documents
              </p>
            </div>
          </div>
        </section>

        {/* Document grid */}
        <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {SAMPLE_DOCUMENTS.map((doc) => (
              <div
                key={doc.title}
                className="flex flex-col rounded-[16px] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] p-5"
              >
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex size-9 items-center justify-center rounded-full bg-[var(--md-sys-color-secondary-container)]">
                    <Icon
                      name={doc.icon}
                      size={18}
                      className="text-[var(--md-sys-color-on-secondary-container)]"
                      aria-hidden
                    />
                  </div>
                  <ScoreRing score={doc.score} size={40} />
                </div>
                <p className="type-title-small font-semibold">{doc.title}</p>
                <p className="mt-1 flex-1 type-body-small text-[var(--md-sys-color-on-surface-variant)]">
                  Score: {doc.score}/100
                </p>
                <a
                  href={`/demo/${doc.file}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-flex items-center gap-1.5 type-label-large font-medium text-[var(--md-sys-color-primary)] hover:underline"
                >
                  <Icon name="download" size={18} aria-hidden />
                  Download sample
                </a>
              </div>
            ))}
          </div>
        </section>

        {/* CTA */}
        <section className="bg-[var(--md-sys-color-surface-container-low)]">
          <div className="mx-auto max-w-6xl px-4 py-16 text-center sm:px-6">
            <h2 className="type-headline-small font-semibold">
              Generate your own coursefiles
            </h2>
            <p className="mx-auto mt-3 max-w-xl type-body-large text-[var(--md-sys-color-on-surface-variant)]">
              Upload your Table 4 and get 7 MQA-quality documents in minutes. Start with 2 free
              generations per month.
            </p>
            <div className="mt-8">
              <Button variant="filled" href="/signup" icon="arrow_forward">
                Sign up free
              </Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--md-sys-color-outline-variant)] py-6 text-center type-body-small text-[var(--md-sys-color-on-surface-variant)]">
        &copy; {new Date().getFullYear()} coursefile.ai
      </footer>
    </div>
  );
}
