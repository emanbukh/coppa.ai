import type { Metadata } from "next";
import { requireMembership, requireUser } from "@/lib/auth/dal";
import { documentTypeLabel } from "@/lib/documents/types";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/rbac/roles";
import { getCreditBalance, totalCredits } from "@/lib/credits/balance";
import { getTenantConfig } from "@/lib/tenant/config";
import { GenerationStatus } from "@/components/app/generation-status";
import {
  Icon,
  Button,
  IconButton,
  Card,
  SearchBar,
  EmptyState,
  Fab,
  CoursefileCard,
} from "@/components/m3";

export const metadata: Metadata = { title: "Dashboard" };

type Generation = {
  id: string;
  course_code: string | null;
  course_name: string | null;
  status: string | null;
  quality_score: number | null;
  created_at: string;
};

function getGreeting(hours: number): string {
  if (hours < 12) return "Good morning";
  if (hours < 18) return "Good afternoon";
  return "Good evening";
}

function getInitials(fullName: string | null | undefined): string {
  if (!fullName) return "?";
  const words = fullName.trim().split(/\s+/);
  if (words.length === 1) return (words[0]?.[0] ?? "?").toUpperCase();
  return ((words[0]?.[0] ?? "") + (words[words.length - 1]?.[0] ?? "")).toUpperCase();
}

const dateFmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

export default async function DashboardPage() {
  const user = await requireUser();
  const membership = await requireMembership();
  const supabase = await createClient();

  const [
    { data: documents },
    tenantConfig,
    balance,
    { data: generations },
  ] = await Promise.all([
    supabase
      .from("documents")
      .select("id, title, doc_type, status, updated_at")
      .eq("institution_id", membership.institutionId)
      .order("updated_at", { ascending: false })
      .limit(5),
    getTenantConfig(supabase, membership.institutionId),
    getCreditBalance(supabase, membership.institutionId),
    supabase
      .from("coursefile_generations" as never)
      .select("id, course_code, course_name, status, quality_score, created_at")
      .eq("institution_id" as never, membership.institutionId)
      .order("created_at" as never, { ascending: false })
      .limit(6) as unknown as Promise<{ data: Generation[] | null; error: unknown }>,
  ]);

  // Fetch per-document scores so the dashboard card shows the same number as
  // the detail page (which recomputes from actual documents, not the stored aggregate).
  type DocScoreRow = { generation_id: string; quality_score: number | null };
  const generationIds = (generations ?? []).map((g) => g.id);
  const { data: docScoreRows } = generationIds.length
    ? await (
        supabase
          .from("coursefile_documents" as never)
          .select("generation_id, quality_score")
          .in("generation_id" as never, generationIds) as unknown as Promise<{
          data: DocScoreRow[] | null;
          error: unknown;
        }>
      )
    : { data: [] as DocScoreRow[] };

  // Build a map: generation_id → computed average score (0–100)
  const docScoreMap = new Map<string, number>();
  if (docScoreRows && docScoreRows.length > 0) {
    const grouped = new Map<string, number[]>();
    for (const row of docScoreRows) {
      if (row.quality_score === null) continue;
      const normalised = row.quality_score > 1
        ? Math.round(row.quality_score)
        : Math.round(row.quality_score * 100);
      const existing = grouped.get(row.generation_id) ?? [];
      existing.push(normalised);
      grouped.set(row.generation_id, existing);
    }
    for (const [gid, scores] of grouped) {
      docScoreMap.set(gid, Math.round(scores.reduce((a, b) => a + b, 0) / scores.length));
    }
  }

  const tier = tenantConfig?.tier ?? "free";
  const credits = totalCredits(balance);

  const greeting = getGreeting(new Date().getHours());
  const initials = getInitials(user.fullName);

  return (
    <div className="mx-auto max-w-6xl">
      {/* Top bar */}
      <header className="flex items-center gap-4 px-4 py-3 sm:px-6">
        <SearchBar placeholder="Search coursefiles, documents…" className="flex-1 max-w-[720px]" />
        <IconButton icon="notifications" label="Notifications" />
        <div
          className="size-10 rounded-full bg-[var(--md-sys-color-primary-container)] flex items-center justify-center text-sm font-medium text-[var(--md-sys-color-on-primary-container)]"
          aria-label={`User: ${user.fullName ?? "Account"}`}
        >
          {initials}
        </div>
      </header>

      {/* Generation status (polls for active/recent generation) */}
      <div className="px-4 sm:px-6 pb-2">
        <GenerationStatus />
      </div>

      {/* Greeting */}
      <div className="px-4 pb-2 sm:px-6">
        <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">
          {greeting}, {user.fullName ?? "there"}
        </h1>
        <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)]">
          {membership.institutionName}
        </p>
      </div>

      {/* Welcome banner — shown when no coursefiles exist */}
      {(!generations || generations.length === 0) && (
        <div className="px-4 sm:px-6">
          <div className="rounded-[28px] bg-[var(--md-sys-color-primary-container)] p-6 grid gap-4">
            <h2 className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-primary-container)]">
              Welcome to coursefile.ai
            </h2>
            <p className="text-[14px] leading-[20px] text-[var(--md-sys-color-on-primary-container)]" style={{ opacity: 0.8 }}>
              Get started in three steps to generate your first coursefile documents.
            </p>
            <div className="flex flex-wrap gap-3">
              <Card variant="filled" className="flex-1 min-w-[220px] p-4 grid gap-2 bg-[var(--md-sys-color-surface)] rounded-[16px]">
                <div className="flex items-center gap-2">
                  <div className="size-8 rounded-full bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] flex items-center justify-center text-[14px] font-medium">1</div>
                  <span className="text-[16px] font-medium text-[var(--md-sys-color-on-surface)]">Connect Google Drive</span>
                </div>
                <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
                  Link your Drive so generated documents are delivered automatically.
                </p>
                <Button variant="tonal" size="small" icon="add_link" href="/workspace/settings/drive">
                  Connect Drive
                </Button>
              </Card>
              <Card variant="filled" className="flex-1 min-w-[220px] p-4 grid gap-2 bg-[var(--md-sys-color-surface)] rounded-[16px]">
                <div className="flex items-center gap-2">
                  <div className="size-8 rounded-full bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] flex items-center justify-center text-[14px] font-medium">2</div>
                  <span className="text-[16px] font-medium text-[var(--md-sys-color-on-surface)]">Upload a Table 4</span>
                </div>
                <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
                  Upload your programme&apos;s Table 4 (Excel or PDF) to begin.
                </p>
                <Button variant="tonal" size="small" icon="upload_file" href="/workspace/upload">
                  Upload Table 4
                </Button>
              </Card>
              <Card variant="filled" className="flex-1 min-w-[220px] p-4 grid gap-2 bg-[var(--md-sys-color-surface)] rounded-[16px]">
                <div className="flex items-center gap-2">
                  <div className="size-8 rounded-full bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] flex items-center justify-center text-[14px] font-medium">3</div>
                  <span className="text-[16px] font-medium text-[var(--md-sys-color-on-surface)]">Generate coursefiles</span>
                </div>
                <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
                  AI generates all seven coursefile sections aligned to MQA/MQF standards.
                </p>
              </Card>
            </div>
          </div>
        </div>
      )}

      {/* Two-column layout */}
      <div className="flex flex-wrap gap-6 px-4 py-4 sm:px-6">
        {/* Left column — Active coursefiles */}
        <div className="flex-1 min-w-0 basis-[560px] grid gap-4">
          <h2 className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">
            Active coursefiles
          </h2>
          {!generations || generations.length === 0 ? (
            <EmptyState
              icon="folder_open"
              title="No coursefiles yet"
              description="Upload a Table 4 to generate your first coursefile."
              action={{ label: "Upload Table 4", href: "/workspace/upload" }}
            />
          ) : (
            <div className="flex flex-wrap gap-3">
              {generations.map((g) => {
                // Prefer the score computed from actual documents (matches detail page).
                // Fall back to the stored aggregate only when no documents exist yet.
                const docAvg = docScoreMap.get(g.id);
                const rawScore = g.quality_score;
                const storedScore = rawScore != null
                  ? (rawScore > 1 ? Math.round(rawScore) : Math.round(rawScore * 100))
                  : 0;
                const score = docAvg ?? storedScore;
                return (
                  <div key={g.id} className="basis-[400px] flex-1 min-w-[280px]">
                    <CoursefileCard
                      id={g.id}
                      code={g.course_code ?? "Unknown"}
                      name={g.course_name ?? ""}
                      score={score}
                      docsAt90={0}
                      totalDocs={0}
                      updatedAt={g.created_at}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right column */}
        <div className="basis-[320px] min-w-[280px] grid gap-4 content-start">
          {/* Credits card */}
          <Card variant="filled" className="p-4 grid gap-2">
            <p className="text-[16px] leading-[24px] font-medium text-[var(--md-sys-color-on-surface)]">
              Credits
            </p>
            <div className="flex items-baseline justify-between">
              <span className="text-[28px] leading-[36px] font-normal tabular-nums text-[var(--md-sys-color-on-surface)]">
                {credits}
              </span>
              <span className="text-[14px] leading-[20px] text-[var(--md-sys-color-on-surface-variant)] capitalize">
                {tier} plan
              </span>
            </div>
            <div className="grid gap-1">
              {balance.monthly_credits > 0 && (
                <div className="flex items-center justify-between text-[13px] leading-[18px] text-[var(--md-sys-color-on-surface-variant)]">
                  <span>{balance.monthly_credits} monthly</span>
                  {balance.monthly_reset_at && (
                    <span>
                      resets{" "}
                      {new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short" }).format(
                        new Date(balance.monthly_reset_at)
                      )}
                    </span>
                  )}
                </div>
              )}
              {balance.purchased_credits > 0 && (
                <p className="text-[13px] leading-[18px] text-[var(--md-sys-color-on-surface-variant)]">
                  {balance.purchased_credits} purchased
                </p>
              )}
            </div>
            <a
              href="/workspace/settings/subscription"
              className="text-[13px] leading-[18px] font-medium text-[var(--md-sys-color-primary)] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--md-sys-color-primary)]"
            >
              Buy credits
            </a>
          </Card>

          {/* Recent activity */}
          {documents && documents.length > 0 && (
            <div className="grid gap-1">
              <h3 className="text-[12px] leading-[16px] font-medium tracking-[0.5px] text-[var(--md-sys-color-on-surface-variant)] px-1 uppercase">
                Recent activity
              </h3>
              <div className="rounded-[12px] bg-[var(--md-sys-color-surface-container)] overflow-hidden">
                {documents.map((d) => (
                  <a
                    key={d.id}
                    href={`/workspace/documents/${d.id}`}
                    className="flex items-center gap-3 px-4 py-3 hover:bg-[var(--md-sys-color-surface-container-high)] transition-colors border-b border-[var(--md-sys-color-outline-variant)] last:border-0"
                  >
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--md-sys-color-primary-container)]">
                      <Icon
                        name="description"
                        size={20}
                        className="text-[var(--md-sys-color-on-primary-container)]"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[14px] leading-[20px] font-medium text-[var(--md-sys-color-on-surface)] truncate">
                        {d.title}
                      </p>
                      <p className="text-[12px] leading-[16px] text-[var(--md-sys-color-on-surface-variant)] truncate">
                        {documentTypeLabel(d.doc_type)} · {d.status}
                      </p>
                    </div>
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* JARVIS quick panel */}
          <Card variant="outlined" className="p-4 grid gap-3">
            <p className="text-[16px] leading-[24px] font-medium text-[var(--md-sys-color-on-surface)]">
              Ask JARVIS
            </p>
            <p className="text-[14px] leading-[20px] text-[var(--md-sys-color-on-surface-variant)]">
              Get academic guidance, review a document, or explore compliance.
            </p>
            <Button variant="tonal" icon="auto_awesome" href="/workspace/agents/jarvis">
              Open JARVIS
            </Button>
          </Card>
        </div>
      </div>

      {/* Mobile FAB */}
      <div className="fixed bottom-24 right-4 sm:hidden" aria-hidden="true">
        <Fab variant="primary" icon="add" label="New Coursefile" href="/workspace/upload" />
      </div>
    </div>
  );
}
