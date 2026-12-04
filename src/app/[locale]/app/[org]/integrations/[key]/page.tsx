import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { buttonClass } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { IntForm } from "@/components/integrations/forms";
import { createKey, decideAction, revokeKey } from "@/lib/actions/integrations";
import { INTEGRATIONS, pill, type IntegrationKey } from "@/lib/integrations/catalog";
import { workspaceStatuses } from "@/lib/integrations/status";
import { hasAiConnections } from "@/lib/data/features";
import { SITE_URL } from "@/lib/supabase/env";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Key = { id: string; name: string; client: string; scope: string; prefix: string; created_at: string; expires_at: string | null; last_used_at: string | null; revoked_at: string | null };
type Action = { id: string; tool: string; summary: string; status: string; error: string | null; created_at: string };
type Call = { id: number; tool: string; ok: boolean; error: string | null; at: string };

/** One integration: what it does, value, requirements, steps, real status, and (for AI) keys, approvals and calls. */
export default async function IntegrationPage({ params }: { params: Promise<{ locale: Locale; org: string; key: string }> }) {
  const { locale, org, key } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  const ai = await hasAiConnections();
  const item = INTEGRATIONS.find((i) => i.key === key);
  if (!item || !can("integrations.manage") || !ai) notFound();
  const [t, format] = await Promise.all([getTranslations("integrations"), getFormatter()]);
  const st = (await workspaceStatuses(ws.id, ai))[key as IntegrationKey];
  const isAi = item.group === "ai";
  const dt = (d: string | null) => (d ? format.dateTime(new Date(d), { dateStyle: "medium", timeStyle: "short" }) : t("never"));
  const needs = isAi ? t("nd_ai") : key === "screens" ? t("nd_screens") : item.availability === "platform" ? t("nd_platform") : t("nd_planned");
  const endpoint = `${SITE_URL}/api/mcp`;

  let aiBody: React.ReactNode = null;
  if (isAi) {
    const supabase = await createClient();
    const client = key === "mcp" ? "other" : key;
    const [{ data: keys }, { data: actions }, { data: calls }] = await Promise.all([
      supabase.from("api_tokens").select("id, name, client, scope, prefix, created_at, expires_at, last_used_at, revoked_at").eq("org_id", ws.id).eq("client", client).order("created_at", { ascending: false }),
      supabase.from("agent_actions").select("id, tool, summary, status, error, created_at").eq("org_id", ws.id).order("created_at", { ascending: false }).limit(30),
      supabase.from("mcp_calls").select("id, tool, ok, error, at").eq("org_id", ws.id).order("at", { ascending: false }).limit(15),
    ]);
    const ks = (keys ?? []) as Key[]; const as = (actions ?? []) as Action[]; const cs = (calls ?? []) as Call[];
    const pending = as.filter((a) => a.status === "pending");
    aiBody = (
      <>
        <section className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line" data-testid="approvals">
          <h2 className="text-lg font-bold">{t("approvals")}</h2>
          {pending.length === 0 ? <p className="mt-2 text-ink-soft">{t("noApprovals")}</p> : (
            <ul className="mt-3 grid gap-2">
              {pending.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-3 rounded-[14px] bg-accent/30 p-3" data-action={a.summary}>
                  <span className="flex-1 font-semibold" dir="auto">{a.summary}</span>
                  {can("orders.manage") && <>
                    <IntForm action={decideAction} submit={t("approve")} size="sm" className="flex items-center gap-2"><input type="hidden" name="id" value={a.id} /><input type="hidden" name="approve" value="true" /></IntForm>
                    <IntForm action={decideAction} submit={t("reject")} variant="ghost" size="sm" className="flex items-center gap-2"><input type="hidden" name="id" value={a.id} /><input type="hidden" name="approve" value="false" /></IntForm>
                  </>}
                </li>
              ))}
            </ul>
          )}
          {as.filter((a) => a.status !== "pending").length > 0 && (
            <ul className="mt-3 grid gap-1 text-sm text-ink-soft">{as.filter((a) => a.status !== "pending").slice(0, 8).map((a) => <li key={a.id}><span dir="auto">{a.summary}</span> · {t(`as_${a.status}`)}{a.error ? ` · ${a.error}` : ""}</li>)}</ul>
          )}
        </section>
        <section className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line" data-testid="keys">
          <h2 className="text-lg font-bold">{t("keys")}</h2>
          <p className="mt-1 text-sm text-ink-soft">{t("privacyNote")}</p>
          <dl className="mt-3 grid gap-1 text-sm"><dt className="font-semibold">{t("endpoint")}</dt><dd><code dir="ltr" className="select-all break-all rounded bg-mist px-2 py-1">{endpoint}</code> <span className="text-ink-soft">{t("endpointHeader")}</span></dd></dl>
          {ks.length === 0 ? <p className="mt-3 text-ink-soft">{t("noKeys")}</p> : (
            <ul className="mt-3 divide-y divide-line">
              {ks.map((k) => (
                <li key={k.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 text-sm" data-key={k.name}>
                  <b>{k.name}</b><code dir="ltr" className="text-ink-soft">{k.prefix}…</code><span>{t(`sc_${k.scope}`)}</span>
                  <span className="text-ink-soft">{t("lastUsed")}: {dt(k.last_used_at)}</span>
                  {k.revoked_at ? <span className="ms-auto font-semibold text-bad">{t("revoked")}</span> : <>
                    {k.expires_at && <span className="text-ink-soft">{t("expires")}: {format.dateTime(new Date(k.expires_at), { dateStyle: "medium" })}</span>}
                    <IntForm action={revokeKey} submit={t("revoke")} variant="danger" size="sm" className="ms-auto flex items-center gap-2"><input type="hidden" name="id" value={k.id} /></IntForm>
                  </>}
                </li>
              ))}
            </ul>
          )}
          <h3 className="mt-5 font-bold">{t("newKey")}</h3>
          <IntForm action={createKey} submit={t("create")} className="mt-2 grid gap-3" testId="new-key" endpoint={endpoint}>
            <input type="hidden" name="org" value={ws.id} /><input type="hidden" name="client" value={client} />
            <div className="grid gap-3 sm:grid-cols-3 [&>*]:min-w-0">
              <TextField name="name" label={t("keyName")} required minLength={2} maxLength={60} defaultValue={t(`n_${key}`)} />
              <label className="grid gap-1.5 font-semibold">{t("keyScope")}
                <select name="scope" className="h-11 w-full min-w-0 rounded-[var(--radius-field)] border border-line bg-sheet px-3 font-normal"><option value="read">{t("sc_read")}</option><option value="act">{t("sc_act")}</option></select></label>
              <TextField name="days" type="number" min={1} max={365} defaultValue="90" label={t("keyDays")} required />
            </div>
          </IntForm>
        </section>
        <section className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line" data-testid="calls">
          <h2 className="text-lg font-bold">{t("calls")}</h2>
          {cs.length === 0 ? <p className="mt-2 text-ink-soft">{t("noCalls")}</p> : (
            <ul className="mt-2 grid gap-1 text-sm">{cs.map((c) => <li key={c.id} className="flex flex-wrap gap-2"><code dir="ltr">{c.tool}</code><span className={c.ok ? "text-ok" : "text-bad"}>{c.ok ? "✓" : `✗ ${c.error ?? ""}`}</span><span className="ms-auto text-ink-soft">{dt(c.at)}</span></li>)}</ul>
          )}
        </section>
      </>
    );
  }

  return (
    <div className="mx-auto grid min-w-0 max-w-4xl gap-6 [&>*]:min-w-0">
      <div>
        <Link href={`/app/${ws.slug}/integrations`} className="text-sm font-semibold text-tunnel underline">{t("title")}</Link>
        <div className="mt-2 flex flex-wrap items-center gap-3"><h1 className="display break-words text-[clamp(2.2rem,8vw,3rem)] text-tunnel">{t(`n_${key}`)}</h1>
          <span className={`rounded-full px-3 py-1 text-sm font-semibold ${pill[st.status]}`} data-testid="int-status" data-status={st.status}>{item.availability === "platform" && st.status === "unavailable" ? t("av_platform") : t(`st_${st.status}`)}</span></div>
      </div>
      <section className="grid gap-4 rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line sm:grid-cols-2">
        <div><h2 className="font-bold">{t("whatItDoes")}</h2><p className="mt-1 text-ink-soft">{t(`w_${key}`)}</p></div>
        {t.has(`v_${key}`) && <div><h2 className="font-bold">{t("value")}</h2><p className="mt-1 text-ink-soft">{t(`v_${key}`)}</p></div>}
        <div><h2 className="font-bold">{t("needs")}</h2><p className="mt-1 text-ink-soft">{needs}</p></div>
        <div><h2 className="font-bold">{t("status")}</h2>
          <p className="mt-1 text-sm">{t("lastSuccess")}: {dt(st.lastSuccess)}</p>
          {st.lastError && <p className="mt-1 text-sm text-bad">{t("lastError")}: <span dir="ltr">{st.lastError}</span></p>}</div>
      </section>
      {isAi && (
        <section className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line">
          <h2 className="font-bold">{t("steps")}</h2>
          <ol className="mt-2 grid list-decimal gap-2 ps-5 text-sm">{["aiSteps1", "aiSteps2", "aiSteps3", "aiSteps4"].map((k) => <li key={k}>{t(k)}</li>)}</ol>
        </section>
      )}
      {key === "screens" && <Link href={`/app/${ws.slug}/outdoor/screens`} className={buttonClass("primary")}>{t("toScreens")}</Link>}
      {aiBody}
    </div>
  );
}
