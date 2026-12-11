import type { Metadata } from "next";
import { ActionForm } from "@/components/app/action-form";
import { Button } from "@/components/m3/button";
import { ModelOptions } from "@/components/ai/model-options";
import { Card } from "@/components/m3/card";
import { Icon } from "@/components/m3/icon";
import { StatusChip } from "@/components/m3/status-chip";
import { refreshAiModels, removeAiKey, saveAiKey, saveAiPreferences } from "@/lib/actions/ai-settings";
import { loadAiConfig } from "@/lib/ai/config.server";
import { toModelChoices } from "@/lib/ai/model-choices";
import { EFFORT_LEVELS, filterUserFacingModels, resolveProviderLabel } from "@/lib/ai/models";
import { PROVIDER_IDS, PROVIDERS } from "@/lib/ai/providers";
import { requireMembership } from "@/lib/auth/dal";
import { can } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "AI settings" };
const selectClass = "h-10 w-full rounded-sm border border-[var(--md-sys-color-outline)] bg-transparent px-3 text-[16px] text-[var(--md-sys-color-on-surface)] focus:outline-[var(--md-sys-color-primary)]";

export default async function AiSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ openrouter?: string; reason?: string }>;
}) {
  const membership = await requireMembership();
  const manage = can(membership.role, "institution.manage");
  const supabase = await createClient();
  const config = await loadAiConfig(supabase, membership.institutionId);
  const encryptionReady = Boolean(process.env.COURSEFILE_ENCRYPTION_KEY);
  const connectedCount = config.connections.filter((c) => c.apiKey).length;
  const userModels = filterUserFacingModels(config.models);
  const sp = await searchParams;

  return (
    <div className="grid gap-6 max-w-3xl">
      <div>
        <h1 className="text-[32px] leading-[40px] font-normal text-[var(--md-sys-color-on-surface)]">AI providers</h1>
        <p className="text-[16px] leading-[24px] text-[var(--md-sys-color-on-surface-variant)]">
          Connect one or more providers. Every chat model each key can use appears in the Model menu of every chat and of
          Draft with AI. Keys are checked with the provider, encrypted before storage and never shown again — only the
          last four characters. Usage is billed to each provider account.
        </p>
      </div>

      {config.connections.some((c) => c.problem) && (
        <Card variant="outlined" className="p-4 flex items-start gap-3" style={{ borderColor: "var(--md-sys-color-error)", backgroundColor: "color-mix(in srgb, var(--md-sys-color-error-container) 30%, transparent)" }}>
          <Icon name="warning" size={20} className="shrink-0 mt-0.5 text-[var(--md-sys-color-on-error-container)]" />
          <div>
            <p className="text-[16px] font-medium text-[var(--md-sys-color-on-error-container)]">An API key needs attention</p>
            <p className="text-[14px] text-[var(--md-sys-color-on-error-container)]">
              {config.connections
                .filter((c) => c.problem)
                .map((c) => `${PROVIDERS[c.provider].label}: ${c.problem}`)
                .join(" ")}
            </p>
          </div>
        </Card>
      )}

      {sp.openrouter === "connected" && (
        <Card variant="outlined" className="p-4 flex items-start gap-3" style={{ borderColor: "var(--md-score-excellent-container)", backgroundColor: "color-mix(in srgb, var(--md-score-excellent-container) 20%, transparent)" }}>
          <Icon name="check_circle" size={20} className="shrink-0 mt-0.5" />
          <div>
            <p className="text-[16px] font-medium" style={{ color: "var(--md-score-excellent-on)" }}>OpenRouter connected</p>
            <p className="text-[14px]" style={{ color: "var(--md-score-excellent-on)" }}>
              Your OpenRouter account has been linked. Models are now available across all chats.
            </p>
          </div>
        </Card>
      )}

      {sp.openrouter === "error" && (
        <Card variant="outlined" className="p-4 flex items-start gap-3" style={{ borderColor: "var(--md-sys-color-error)", backgroundColor: "color-mix(in srgb, var(--md-sys-color-error-container) 30%, transparent)" }}>
          <Icon name="warning" size={20} className="shrink-0 mt-0.5 text-[var(--md-sys-color-on-error-container)]" />
          <div>
            <p className="text-[16px] font-medium text-[var(--md-sys-color-on-error-container)]">OpenRouter connection failed</p>
            <p className="text-[14px] text-[var(--md-sys-color-on-error-container)]">
              {sp.reason === "missing_code" && "OpenRouter did not return an authorisation code. Please try again."}
              {sp.reason === "missing_verifier" && "The connection session expired. Please start the flow again."}
              {sp.reason === "forbidden" && "You need owner or admin access to connect a provider."}
              {sp.reason === "exchange_failed" && "OpenRouter rejected the authorisation code. Please try again."}
              {sp.reason === "encryption_unavailable" && "The server is not configured to store API keys. Contact your administrator."}
              {sp.reason === "save_failed" && "The key could not be saved. Please try again."}
              {!sp.reason && "An unexpected error occurred. Please try again."}
            </p>
          </div>
        </Card>
      )}

      <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]" data-testid="ai-connected-count">
        {connectedCount === 0 ? "No provider connected — agents are unavailable." : `${connectedCount} provider(s) connected · ${userModels.length} models available.`}
      </p>

      {manage && !encryptionReady && (
        <p role="alert" className="text-[14px] text-[var(--md-sys-color-error)]">
          API key storage is temporarily unavailable. Please contact your administrator.
        </p>
      )}

      <ul className="grid gap-3">
        {PROVIDER_IDS.map((id) => {
          const def = PROVIDERS[id];
          const conn = config.connections.find((c) => c.provider === id);
          const stored = conn?.source === "institution";
          return (
            <li key={id}>
              <Card variant="outlined" className="p-4 grid gap-3" aria-label={def.label}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[16px] font-medium text-[var(--md-sys-color-on-surface)]">{def.label}</span>
                  <span data-testid={`ai-status-${id}`}>
                    {stored && conn?.apiKey && (
                      <StatusChip variant="connected" />
                    )}
                    {stored && !conn?.apiKey && <StatusChip variant="needs-attention" />}
                    {conn?.source === "environment" && <StatusChip variant="connected" />}
                    {!conn && <StatusChip variant="not-configured" />}
                  </span>
                  {stored && conn?.apiKey && (
                    <span className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
                      •••• {conn.keyLast4} · {conn.models.length} models
                    </span>
                  )}
                  {conn?.source === "environment" && (
                    <span className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
                      Using the server&apos;s key (ANTHROPIC_API_KEY) · {conn.models.length} models
                    </span>
                  )}
                </div>
                {manage ? (
                  <div className="grid gap-2">
                    {id === "openrouter" ? (
                      /* OpenRouter uses OAuth PKCE — no manual key input */
                      <div className="grid gap-2">
                        {!stored && (
                          <div>
                            <Button href="/api/openrouter/connect" variant="tonal" icon="link">
                              Connect with OpenRouter
                            </Button>
                            <p className="mt-1.5 text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                              You will be redirected to OpenRouter to authorise access. A key will be created automatically.
                            </p>
                          </div>
                        )}
                        {stored && (
                          <div className="flex flex-wrap gap-2">
                            {conn?.apiKey && (
                              <ActionForm action={refreshAiModels} submitLabel="Refresh model list" variant="outline" size="sm" pendingLabel="Loading…" ariaLabel="Refresh OpenRouter models">
                                <input type="hidden" name="provider" value={id} />
                              </ActionForm>
                            )}
                            <Button href="/api/openrouter/connect" variant="outlined" icon="sync">
                              Reconnect OpenRouter
                            </Button>
                            <ActionForm
                              action={removeAiKey}
                              submitLabel="Disconnect"
                              variant="ghost"
                              size="sm"
                              confirmMessage="OpenRouter models will disappear from every chat."
                              ariaLabel="Disconnect OpenRouter"
                            >
                              <input type="hidden" name="provider" value={id} />
                            </ActionForm>
                          </div>
                        )}
                      </div>
                    ) : (
                      /* All other providers: manual API key input */
                      <>
                        <ActionForm
                          action={saveAiKey}
                          submitLabel={stored ? "Replace key" : "Save key & load models"}
                          pendingLabel={`Checking with ${def.label}…`}
                          ariaLabel={`${def.label} API key`}
                          size="sm"
                        >
                          <input type="hidden" name="provider" value={id} />
                          <div className="grid gap-1.5">
                            <label htmlFor={`ai-key-${id}`} className="text-[14px] font-medium text-[var(--md-sys-color-on-surface-variant)]">
                              <span className="flex items-center gap-1.5">
                                <Icon name="key" size={18} />
                                {def.label} API key
                              </span>
                            </label>
                            <input
                              id={`ai-key-${id}`}
                              name="apiKey"
                              type="password"
                              autoComplete="off"
                              spellCheck={false}
                              placeholder={def.keyPlaceholder}
                              required
                              className="h-14 rounded-sm border border-[var(--md-sys-color-outline)] bg-transparent px-4 text-[16px] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)] focus:outline-[var(--md-sys-color-primary)]"
                            />
                            <p className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">Create one at {def.consoleUrl}.</p>
                          </div>
                        </ActionForm>
                        {stored && (
                          <div className="flex flex-wrap gap-2">
                            {conn?.apiKey && (
                              <ActionForm action={refreshAiModels} submitLabel="Refresh model list" variant="outline" size="sm" pendingLabel="Loading…" ariaLabel={`Refresh ${def.label} models`}>
                                <input type="hidden" name="provider" value={id} />
                              </ActionForm>
                            )}
                            <ActionForm
                              action={removeAiKey}
                              submitLabel="Remove key"
                              variant="ghost"
                              size="sm"
                              confirmMessage={`${def.label} models will disappear from every chat.`}
                              ariaLabel={`Remove ${def.label} key`}
                            >
                              <input type="hidden" name="provider" value={id} />
                            </ActionForm>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                ) : null}
              </Card>
            </li>
          );
        })}
      </ul>

      {!manage && (
        <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">Only owners and administrators can change API keys.</p>
      )}

      {userModels.length > 0 && manage && (
        <Card variant="outlined" className="p-6 grid gap-4">
          <div>
            <h2 className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">Defaults</h2>
            <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">Used for new conversations and drafts. A different model can be chosen in each chat.</p>
          </div>
          <ActionForm action={saveAiPreferences} submitLabel="Save defaults" resetOnSuccess={false} ariaLabel="AI defaults">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <label htmlFor="ai-default-model" className="text-[14px] font-medium text-[var(--md-sys-color-on-surface-variant)]">Default model</label>
                <select id="ai-default-model" name="defaultModel" defaultValue={config.defaultModel ?? undefined} className={selectClass}>
                  <ModelOptions models={toModelChoices(userModels)} />
                </select>
              </div>
              <div className="grid gap-1.5">
                <label htmlFor="ai-effort" className="text-[14px] font-medium text-[var(--md-sys-color-on-surface-variant)]">Effort (Claude models that support it)</label>
                <select id="ai-effort" name="effort" defaultValue={config.effort ?? "medium"} className={selectClass}>
                  {EFFORT_LEVELS.map((e) => (
                    <option key={e} value={e}>{e}</option>
                  ))}
                </select>
              </div>
              <label className="min-h-11 flex items-center gap-2 text-[14px] text-[var(--md-sys-color-on-surface)] sm:col-span-2">
                <input type="checkbox" name="memberModelChoice" defaultChecked={config.memberModelChoice} />
                <span>
                  Members can choose any model in each chat
                  <span className="block text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                    Turn off to control cost: lecturers and other members then use the institution default; owners and admins can still choose.
                  </span>
                </span>
              </label>
            </div>
          </ActionForm>
        </Card>
      )}

      <section aria-labelledby="models-heading" className="grid gap-3">
        <h2 id="models-heading" className="text-[22px] leading-[28px] font-normal text-[var(--md-sys-color-on-surface)]">
          Available models{" "}
          <span className="text-[16px] font-normal text-[var(--md-sys-color-on-surface-variant)]">({userModels.length})</span>
        </h2>
        {userModels.length === 0 ? (
          <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">Models appear here, straight from each provider, once a key is saved.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-lowest)]">
            <table className="w-full text-[14px]">
              <caption className="sr-only">Models available with the connected keys</caption>
              <thead className="border-b border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container)] text-left text-[var(--md-sys-color-on-surface-variant)]">
                <tr>
                  <th className="px-4 py-3 font-medium">Provider</th>
                  <th className="px-4 py-3 font-medium">Model</th>
                  <th className="px-4 py-3 font-medium">ID</th>
                  <th className="px-4 py-3 font-medium">Max output</th>
                  <th className="px-4 py-3 font-medium">Effort levels</th>
                  <th className="px-4 py-3 font-medium">AI drafting</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--md-sys-color-outline-variant)]">
                {userModels.map((m) => (
                  <tr key={m.key} className="hover:bg-[var(--md-sys-color-surface-container-high)]">
                    <td className="px-4 py-3 text-[12px] text-[var(--md-sys-color-on-surface-variant)]">{resolveProviderLabel(m)}</td>
                    <td className="px-4 py-3 font-medium text-[var(--md-sys-color-on-surface)]">
                      {m.displayName}
                      {m.key === config.defaultModel && (
                        <span className="ml-2 inline-flex h-5 items-center rounded-full px-2 text-[11px] font-medium bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]">
                          default
                        </span>
                      )}
                      {m.lifecycle === "deprecated" && (
                        <span className="ml-2 inline-flex h-5 items-center rounded-full px-2 text-[11px] font-medium border border-[var(--md-sys-color-outline)] text-[var(--md-sys-color-on-surface-variant)]">
                          deprecated
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <code className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">{m.id}</code>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-[var(--md-sys-color-on-surface)]">{m.maxTokens ? m.maxTokens.toLocaleString("en-GB") : "—"}</td>
                    <td className="px-4 py-3 text-[12px] text-[var(--md-sys-color-on-surface)]">{m.effortLevels.length ? m.effortLevels.join(", ") : "—"}</td>
                    <td className="px-4 py-3 text-[12px] text-[var(--md-sys-color-on-surface)]">{m.structuredOutputs ? "Yes" : "No"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
