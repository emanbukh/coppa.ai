import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { AgentAvatar } from "@/components/agents/agent-avatar";
import { ChatPanel, type UiMessage } from "@/components/chat/chat-panel";
import { ConversationSidebar } from "@/components/chat/conversation-sidebar";
import { getAgent, isAgentId } from "@/lib/agents/registry";
import { requireMembership } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { loadAiConfig, modelsForRole } from "@/lib/ai/config.server";
import { toModelChoices } from "@/lib/ai/model-choices";
import { chooseModel, filterUserFacingModels } from "@/lib/ai/models";
import { loadSkill } from "@/lib/agents/skills/loader.server";
import { ProjectPanel } from "@/components/projects/project-panel";
import { can } from "@/lib/rbac/roles";
import { getTenantConfig } from "@/lib/tenant/config";
import { TIER_LIMITS } from "@/lib/tenant/types";
import { Icon, Button } from "@/components/m3";

const storedFileSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  fileName: z.string(),
  format: z.enum(["pdf", "docx", "xlsx"]),
  sizeBytes: z.number(),
  pageCount: z.number().nullable(),
  documentType: z.string().nullable(),
});

function storedFiles(metadata: unknown) {
  const list = (metadata as { files?: unknown } | null)?.files;
  return Array.isArray(list) ? list.flatMap((f) => { const p = storedFileSchema.safeParse(f); return p.success ? [p.data] : []; }) : [];
}

function storedActivities(metadata: unknown) {
  const list = (metadata as { activities?: unknown } | null)?.activities;
  return Array.isArray(list) ? list.filter((a): a is string => typeof a === "string").map((label, i) => ({ id: `a${i}`, label, status: "done" as const })) : [];
}

const JEBAT_WELCOME = {
  en: "Welcome. To begin developing your academic course materials, please upload the existing Table 4 for your subject. I will analyze the curriculum structure, Course Learning Outcomes, Programme Learning Outcomes, Student Learning Time, assessment methods and course content. Based on this analysis, I can improve your Table 4 and generate a complete set of academic documents.",
  ms: "Selamat datang. Untuk memulakan pembangunan bahan kursus anda, sila muat naik Table 4 sedia ada bagi subjek anda. Saya akan menganalisis struktur kurikulum, Hasil Pembelajaran Kursus, Hasil Pembelajaran Program, Masa Pembelajaran Pelajar, kaedah penilaian dan kandungan kursus. Berdasarkan analisis ini, saya boleh menambah baik Table 4 anda dan menjana set dokumen akademik yang lengkap.",
};

function storedSources(metadata: unknown): Array<{ label: string; title: string }> {
  const list = (metadata as { sources?: unknown } | null)?.sources;
  return Array.isArray(list)
    ? list.flatMap((s) => (s && typeof s.label === "string" && typeof s.title === "string" ? [{ label: s.label, title: s.title }] : []))
    : [];
}

export async function generateMetadata({ params }: PageProps<"/workspace/agents/[agentId]">) {
  const { agentId } = await params;
  return { title: isAgentId(agentId) ? getAgent(agentId).codename : "Agent" };
}

export default async function AgentPage({ params, searchParams }: PageProps<"/workspace/agents/[agentId]">) {
  const { agentId } = await params;
  if (!isAgentId(agentId)) notFound();
  const agent = getAgent(agentId);
  const membership = await requireMembership();
  const sp = await searchParams;
  const requested = z.uuid().safeParse(sp.c);
  const supabase = await createClient();

  const tenantConfigForGate = await getTenantConfig(supabase, membership.institutionId);
  const canChat = TIER_LIMITS[tenantConfigForGate?.tier ?? "free"].canChat;
  if (!canChat) {
    return (
      <div className="flex flex-1 items-center justify-center p-8">
        <div className="text-center max-w-md">
          <Icon name="auto_awesome" size={48} className="text-[var(--md-sys-color-primary)] mx-auto mb-4" />
          <h1 className="type-headline-small font-semibold mb-2">Upgrade to access JARVIS</h1>
          <p className="type-body-medium text-[var(--md-sys-color-on-surface-variant)] mb-6">
            JARVIS AI chat is available on Basic and Pro plans. Get academic guidance, document reviews, and compliance checks.
          </p>
          <Button variant="filled" href="/workspace/settings/subscription">
            Upgrade Plan
          </Button>
        </div>
      </div>
    );
  }

  const { data: conversations } = await supabase
    .from("conversations")
    .select("id, title, updated_at, model, course:courses(id, code)")
    .eq("institution_id", membership.institutionId)
    .eq("agent_id", agentId)
    .order("updated_at", { ascending: false })
    .limit(20);

  let initial: UiMessage[] = [];
  let conversationId: string | null = null;
  const requestedCourse = z.uuid().safeParse(sp.course);
  let course: { id: string; code: string; name: string } | null = null;
  if (requested.success && conversations?.some((c) => c.id === requested.data)) {
    conversationId = requested.data;
    const convCourse = conversations.find((c) => c.id === requested.data)?.course;
    if (convCourse) {
      const { data } = await supabase.from("courses").select("id, code, name").eq("id", convCourse.id).maybeSingle();
      course = data;
    }
    const { data: msgs } = await supabase
      .from("messages")
      .select("id, role, content, agent_id, metadata")
      .eq("conversation_id", conversationId)
      .in("role", ["user", "assistant"])
      .order("created_at", { ascending: true });
    initial = (msgs ?? []).map((m) => ({
      id: m.id,
      role: m.role === "user" ? "user" : "assistant",
      content: m.content,
      agentId: m.agent_id && isAgentId(m.agent_id) ? m.agent_id : undefined,
      sources: storedSources(m.metadata),
      files: storedFiles(m.metadata),
      activities: storedActivities(m.metadata),
    }));
  }

  if (!conversationId && requestedCourse.success) {
    const { data } = await supabase
      .from("courses")
      .select("id, code, name")
      .eq("id", requestedCourse.data)
      .eq("institution_id", membership.institutionId)
      .maybeSingle();
    course = data;
  }

  const isJebat = agent.id === "jebat";
  const requestedProject = z.uuid().safeParse(sp.p);
  const { data: projectRows } = isJebat
    ? await supabase.from("academic_projects").select("id, title").eq("institution_id", membership.institutionId).eq("status", "active").order("updated_at", { ascending: false }).limit(50)
    : { data: null };
  const projects = projectRows ?? [];
  const convProjectId = conversationId ? ((await supabase.from("conversations").select("project_id").eq("id", conversationId).maybeSingle()).data?.project_id ?? null) : null;
  const activeProjectId = isJebat ? (convProjectId ?? (requestedProject.success && projects.some((p) => p.id === requestedProject.data) ? requestedProject.data : null)) : null;
  const { data: t4 } = activeProjectId
    ? await supabase.from("project_documents").select("id").eq("project_id", activeProjectId).eq("category", "table4").in("status", ["ready", "limited"]).limit(1)
    : { data: null };

  const [loadedAi, skill] = await Promise.all([loadAiConfig(supabase, membership.institutionId), loadSkill(agent.id)]);
  const aiConfig = { ...loadedAi, models: modelsForRole(loadedAi, membership.role) };
  const filteredModels = filterUserFacingModels(aiConfig.models);
  const models = toModelChoices(filteredModels);
  const conversationModel = conversationId ? (conversations?.find((c) => c.id === conversationId)?.model ?? null) : null;
  // Choose from filtered models so the initial model always appears in the dropdown.
  const initialModel = chooseModel(filteredModels, conversationModel, aiConfig.defaultModel);

  return (
    <div className="flex h-[calc(100dvh-var(--appshell-topbar-height,0px))] overflow-hidden">
      {/* Conversation list sidebar */}
      <aside
        className="hidden w-[280px] shrink-0 flex-col border-r border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container)] overflow-hidden sm:flex"
        aria-label="Conversation history"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-3 py-3 border-b border-[var(--md-sys-color-outline-variant)]">
          <div className="flex items-center gap-2">
            <AgentAvatar agent={agent} size="sm" />
            <div>
              <p className="type-title-small font-semibold">{agent.codename}</p>
              <p className="type-body-small text-[var(--md-sys-color-on-surface-variant)]">{agent.title}</p>
            </div>
          </div>
          <Link
            href={`/workspace/agents/${agent.id}`}
            className="type-label-medium text-[var(--md-sys-color-primary)] hover:underline"
          >
            New
          </Link>
        </div>
        {/* Search + History */}
        <ConversationSidebar
          agentId={agent.id}
          activeId={conversationId}
          initial={(conversations ?? []).map((c) => ({ id: c.id, title: c.title, courseCode: c.course?.code ?? null }))}
        />
        {/* JARVIS Table 4 project panel */}
        {isJebat && (
          <div className="border-t border-[var(--md-sys-color-outline-variant)] p-3">
            <ProjectPanel projects={projects} activeId={activeProjectId} />
          </div>
        )}
      </aside>

      {/* Chat area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-[var(--md-sys-color-surface)]">
        {/* Context chip */}
        {course && (
          <div className="px-4 pt-3 shrink-0">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] px-3 py-1 type-label-medium">
              <Icon name="menu_book" size={18} aria-hidden />
              Context: {course.code}
            </span>
          </div>
        )}
        <ChatPanel
          key={conversationId ?? `new-${course?.id ?? ""}-${activeProjectId ?? ""}`}
          agentId={agent.id}
          conversationId={conversationId}
          courseId={course?.id ?? null}
          initialMessages={initial}
          models={models}
          initialModel={initialModel}
          canConfigureAi={can(membership.role, "institution.manage")}
          starters={skill?.starters ?? []}
          projectId={activeProjectId}
          projectHasTable4={Boolean(t4?.length)}
          welcome={isJebat ? JEBAT_WELCOME : null}
        />
      </div>
    </div>
  );
}
