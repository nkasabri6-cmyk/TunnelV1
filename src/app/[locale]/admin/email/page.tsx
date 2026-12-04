import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { EmailForm } from "@/components/email/forms";
import { Notice } from "@/components/ui/notice";
import { TextField } from "@/components/ui/field";
import { addSuppression, processQueue, removeSuppression, retryEmail, saveSettings, setSending, testConnection } from "@/lib/actions/email";
import { hasEmailCenter } from "@/lib/data/features";
import { IS_DEMO } from "@/lib/demo/config";
import { getProfile, isStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const TABS = ["templates", "outbox", "performance", "lists", "settings", "audit"] as const;
const CATS = ["account", "orders", "quotes", "payments", "projects", "outdoor", "marketing", "business", "support"];
const PROBLEM = ["failed", "bounced", "complained", "suppressed"];
const STATUSES = ["queued", "sent", "delivered", "opened", "clicked", "bounced", "complained", "failed", "suppressed", "blocked_demo", "cancelled"];
const pill: Record<string, string> = {
  queued: "bg-tunnel-tint text-tunnel", sending: "bg-tunnel-tint text-tunnel", sent: "bg-ok/12 text-ok", delivered: "bg-ok/12 text-ok", opened: "bg-ok/12 text-ok", clicked: "bg-ok/12 text-ok",
  bounced: "bg-bad/10 text-bad", complained: "bg-bad/10 text-bad", failed: "bg-bad/10 text-bad", suppressed: "bg-warn/12 text-warn", blocked_demo: "bg-ink/6 text-ink-soft", cancelled: "bg-ink/6 text-ink-soft",
};
const card = "rounded-[20px] bg-paper p-5 ring-1 ring-line";

type Tpl = { key: string; category: string; audience: string; essential: boolean; marketing: boolean; enabled: boolean };
type Settings = { status: string; domain: string | null; domain_records: { type: string; name: string; value: string; status: string }[]; last_test_at: string | null; last_error: string | null;
  sending_enabled: boolean; rate_per_minute: number; reply_to: string; support_phone: string } & Record<string, string>;

export default async function EmailCenter({ params, searchParams }: { params: Promise<{ locale: Locale }>; searchParams: Promise<{ tab?: string; q?: string; c?: string; s?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!(await hasEmailCenter())) notFound();
  const profile = await getProfile();
  if (!isStaff(profile, ["admin", "support"])) notFound();
  const canEdit = isStaff(profile, ["admin"]);
  const sp = await searchParams;
  const tab = (TABS as readonly string[]).includes(sp.tab ?? "") ? sp.tab! : "templates";
  const t = await getTranslations("emailCenter");
  const format = await getFormatter();
  const supabase = await createClient();
  const { data: settings } = await supabase.from("email_settings").select("*").maybeSingle<Settings>();
  const status = settings?.status ?? "not_configured";

  const tabLink = (k: string) => (
    <Link key={k} href={`/admin/email?tab=${k}`} aria-current={tab === k ? "page" : undefined}
      className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ring-1 ${tab === k ? "bg-ink text-paper ring-ink" : "ring-line hover:ring-ink"}`}>{t(`tab_${k}`)}</Link>
  );
  const banner = IS_DEMO ? <Notice>{t("demoBanner")}</Notice>
    : status !== "connected" ? <Notice tone="warn">{t("notConnectedBanner")}</Notice>
    : !settings?.sending_enabled ? <Notice tone="warn">{t("disabledBanner")}</Notice> : null;

  let body: React.ReactNode = null;
  if (tab === "templates") {
    const [{ data: tpls }, { data: edited }] = await Promise.all([
      supabase.from("email_templates").select("key, category, audience, essential, marketing, enabled").order("sort"),
      supabase.from("email_template_versions").select("template_key").neq("source", "default"),
    ]);
    const editedSet = new Set((edited ?? []).map((e) => e.template_key));
    const q = (sp.q ?? "").trim().toLowerCase();
    const rows = ((tpls ?? []) as Tpl[]).filter((r) => (!sp.c || r.category === sp.c) && (!q || r.key.includes(q) || t(`cat_${r.category}`).toLowerCase().includes(q)));
    body = (
      <>
        <form className="mt-6 flex flex-wrap items-end gap-3" role="search">
          <input type="hidden" name="tab" value="templates" />
          <label className="grid gap-1 text-sm font-semibold">{t("search")}
            <input name="q" defaultValue={sp.q ?? ""} dir="ltr" className="h-11 w-64 max-w-full rounded-[var(--radius-field)] border border-line bg-sheet px-3.5 font-normal" /></label>
          <label className="grid gap-1 text-sm font-semibold">{t("allCategories")}
            <select name="c" defaultValue={sp.c ?? ""} className="h-11 rounded-[var(--radius-field)] border border-line bg-sheet px-3 font-normal">
              <option value="">{t("allCategories")}</option>
              {CATS.map((c) => <option key={c} value={c}>{t(`cat_${c}`)}</option>)}
            </select></label>
          <button className="h-11 rounded-full bg-ink px-5 text-sm font-semibold text-paper">{t("search")}</button>
        </form>
        <p className="mt-4 text-sm text-ink-soft" data-count={rows.length}>{t("templatesCount", { n: rows.length })}</p>
        {rows.length === 0 ? <p className="mt-4 rounded-[20px] bg-cream p-6 text-ink-soft">{t("noMatch")}</p> : (
          <ul className="mt-3 divide-y divide-line overflow-hidden rounded-[20px] bg-paper ring-1 ring-line" data-testid="template-list">
            {rows.map((r) => (
              <li key={r.key}>
                <Link href={`/admin/email/${r.key.replace(/\./g, "-")}`} className="grid gap-1 p-4 hover:bg-mist sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                  <span className="min-w-0"><span className="block truncate font-bold" dir="ltr">{r.key}</span>
                    <span className="block text-sm text-ink-soft">{t(`cat_${r.category}`)} · {t(`aud_${r.audience}`)}</span></span>
                  <span className="flex flex-wrap gap-1.5 text-xs font-semibold">
                    {r.essential && <span className="rounded-full bg-tunnel-tint px-2.5 py-1 text-tunnel">{t("essential")}</span>}
                    {r.marketing && <span className="rounded-full bg-warn/12 px-2.5 py-1 text-warn">{t("marketing")}</span>}
                    {editedSet.has(r.key) && <span className="rounded-full bg-mist px-2.5 py-1">{t("edited")}</span>}
                    <span className={`rounded-full px-2.5 py-1 ${r.enabled ? "bg-ok/12 text-ok" : "bg-ink/6 text-ink-soft"}`}>{r.enabled ? t("on") : t("off")}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </>
    );
  } else if (tab === "outbox") {
    let q = supabase.from("email_outbox").select("id, template_key, locale, to_email, status, attempts, last_error, created_at, is_test, marketing").order("created_at", { ascending: false }).limit(150);
    if (sp.s === "problems") q = q.in("status", PROBLEM); else if (sp.s && STATUSES.includes(sp.s)) q = q.eq("status", sp.s);
    const { data } = await q;
    body = (
      <>
        <div className="mt-6 flex flex-wrap items-center gap-2">
          {["", "problems", ...STATUSES].map((s) => (
            <Link key={s} href={`/admin/email?tab=outbox${s ? `&s=${s}` : ""}`} aria-current={(sp.s ?? "") === s ? "page" : undefined}
              className={`rounded-full px-3 py-1.5 text-sm font-semibold ring-1 ${(sp.s ?? "") === s ? "bg-ink text-paper ring-ink" : "ring-line hover:ring-ink"}`}>
              {s === "" ? t("allStatuses") : s === "problems" ? t("problems") : t(`st_${s}`)}</Link>
          ))}
          {canEdit && <div className="ms-auto"><EmailForm action={processQueue} submit={t("processNow")} ok={t("processed")} inline /></div>}
        </div>
        {(data ?? []).length === 0 ? <p className="mt-6 rounded-[20px] bg-cream p-6 text-ink-soft">{t("noOutbox")}</p> : (
          <div className="mt-4 overflow-x-auto rounded-[20px] bg-paper ring-1 ring-line">
            <table className="w-full min-w-[760px] text-sm" data-testid="outbox">
              <thead className="text-start text-ink-soft"><tr>{["template", "to", "when", "attempts", "error", ""].map((h) => <th key={h} className="px-4 py-3 text-start font-semibold">{h && t(h)}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">
                {(data ?? []).map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3"><span className="font-semibold" dir="ltr">{r.template_key}</span> <span className="text-ink-soft">{r.locale}</span>
                      {r.is_test && <span className="ms-1 rounded-full bg-mist px-2 py-0.5 text-xs">{t("test")}</span>}</td>
                    <td className="px-4 py-3" dir="ltr">{r.to_email}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{format.dateTime(new Date(r.created_at), { dateStyle: "short", timeStyle: "short" })}</td>
                    <td className="px-4 py-3">{r.attempts}</td>
                    <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${pill[r.status] ?? ""}`}>{t(`st_${r.status}`)}</span>
                      {r.last_error && <span className="mt-1 block max-w-xs truncate text-xs text-ink-soft" title={r.last_error} dir="ltr">{r.last_error}</span>}</td>
                    <td className="px-4 py-3">{["failed", "bounced", "cancelled", "blocked_demo", "suppressed"].includes(r.status) && (
                      <EmailForm action={retryEmail} submit={t("retry")} ok={t("retried")} inline variant="ghost"><input type="hidden" name="id" value={r.id} /></EmailForm>)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </>
    );
  } else if (tab === "performance") {
    const [{ data: rows }, { data: evs }] = await Promise.all([
      supabase.from("email_outbox").select("template_key, status").limit(5000),
      supabase.from("email_events").select("type").limit(10000),
    ]);
    const all = rows ?? [];
    const ev = (k: string) => (evs ?? []).filter((e) => e.type === k).length;
    const sent = all.filter((r) => ["sent", "delivered", "opened", "clicked", "bounced", "complained"].includes(r.status)).length;
    const pct = (n: number) => (sent ? Math.round((n / sent) * 1000) / 10 : 0);
    const tiles: [string, number, string | null][] = [
      ["perfBuilt", all.length, null], ["perfSent", sent, null], ["perfDelivered", ev("delivered"), sent ? t("rate", { n: pct(ev("delivered")) }) : null],
      ["perfOpened", ev("opened"), sent ? t("rate", { n: pct(ev("opened")) }) : null], ["perfBounced", ev("bounced"), sent ? t("rate", { n: pct(ev("bounced")) }) : null],
      ["perfComplaints", ev("complained"), sent ? t("rate", { n: pct(ev("complained")) }) : null],
    ];
    const byTpl = new Map<string, { built: number; problems: number }>();
    for (const r of all) { const x = byTpl.get(r.template_key) ?? { built: 0, problems: 0 }; x.built++; if (PROBLEM.includes(r.status)) x.problems++; byTpl.set(r.template_key, x); }
    body = (
      <>
        <p className="mt-6 max-w-2xl text-sm text-ink-soft">{t("perfIntro")}</p>
        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6" data-testid="perf">
          {tiles.map(([k, v, sub]) => (
            <div key={k} className={card}><dt className="text-sm text-ink-soft">{t(k)}</dt><dd className="mt-1 text-2xl font-extrabold" data-count={v}>{v}</dd>{sub && <dd className="text-sm text-ink-soft">{sub}</dd>}</div>
          ))}
        </dl>
        {sent === 0 && <p className="mt-4 rounded-[20px] bg-cream p-4 text-sm text-ink-soft">{t("noDelivery")}</p>}
        <h2 className="mt-8 text-lg font-bold">{t("perfByTemplate")}</h2>
        <ul className="mt-3 divide-y divide-line rounded-[20px] bg-paper ring-1 ring-line">
          {[...byTpl.entries()].sort((a, b) => b[1].built - a[1].built).slice(0, 30).map(([k, v]) => (
            <li key={k} className="flex items-center justify-between gap-3 px-4 py-3 text-sm"><span dir="ltr" className="font-semibold">{k}</span>
              <span className="text-ink-soft">{t("perfBuilt")} {v.built}{v.problems ? ` · ${t("problems")} ${v.problems}` : ""}</span></li>
          ))}
        </ul>
      </>
    );
  } else if (tab === "lists") {
    const [{ data: supp }, { data: cons }] = await Promise.all([
      supabase.from("email_suppressions").select("email, reason, note, created_at").order("created_at", { ascending: false }).limit(200),
      supabase.from("marketing_consents").select("consent"),
    ]);
    const yes = (cons ?? []).filter((c) => c.consent).length;
    body = (
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section className={card}>
          <h2 className="text-lg font-bold">{t("suppressions")}</h2>
          <p className="mt-1 text-sm text-ink-soft">{t("suppressionsHint")}</p>
          <EmailForm action={addSuppression} submit={t("addSuppression")} ok={t("toggled")} className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
            <TextField name="email" type="email" label={t("email")} dir="ltr" required />
            <TextField name="note" label={t("note")} maxLength={300} />
          </EmailForm>
          {(supp ?? []).length === 0 ? <p className="mt-4 text-sm text-ink-soft">{t("noSuppressions")}</p> : (
            <ul className="mt-4 divide-y divide-line" data-testid="suppressions">
              {(supp ?? []).map((s) => (
                <li key={s.email} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                  <span className="min-w-0 flex-1 truncate font-semibold" dir="ltr">{s.email}</span>
                  <span className="rounded-full bg-mist px-2.5 py-1 text-xs font-semibold">{t(`reason_${s.reason}`)}</span>
                  <EmailForm action={removeSuppression} submit={t("unsuppress")} ok={t("toggled")} inline variant="ghost"><input type="hidden" name="email" value={s.email} /></EmailForm>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className={card}>
          <h2 className="text-lg font-bold">{t("consents")}</h2>
          <p className="mt-1 text-sm text-ink-soft">{t("consentHint")}</p>
          <dl className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-[14px] bg-mist p-4"><dt className="text-sm text-ink-soft">{t("consentYes")}</dt><dd className="text-2xl font-extrabold">{yes}</dd></div>
            <div className="rounded-[14px] bg-mist p-4"><dt className="text-sm text-ink-soft">{t("consentNo")}</dt><dd className="text-2xl font-extrabold">{(cons ?? []).length - yes}</dd></div>
          </dl>
        </section>
      </div>
    );
  } else if (tab === "settings") {
    const steps = ["step1", "step2", "step3", "step4", "step5"];
    const s = settings!;
    // automatic sending schedule (M34): read-only status; absent before the migration
    const { data: schedData, error: schedErr } = await supabase.rpc("email_scheduler_status");
    const sched = schedErr ? null : (schedData as { scheduled: boolean; configured: boolean; last_call: { status: number | null; at: string } | null });
    body = (
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className={card} data-testid="connection">
          <h2 className="text-lg font-bold">{t("connTitle")}</h2>
          <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">{t("connStatus")}:
            <span className={`rounded-full px-3 py-1 font-semibold ${status === "connected" ? "bg-ok/12 text-ok" : status === "failed" ? "bg-bad/10 text-bad" : "bg-ink/6 text-ink-soft"}`} data-status={status}>{t(`status_${status}`)}</span>
            <span className="text-ink-soft">{s.last_test_at ? t("lastTest", { date: format.dateTime(new Date(s.last_test_at), { dateStyle: "short", timeStyle: "short" }) }) : t("never")}</span></p>
          {s.last_error && <p className="mt-2 text-sm text-bad" dir="ltr">{s.last_error}</p>}
          {canEdit && <EmailForm action={testConnection} submit={t("testConnection")} ok={t("testOk")} className="mt-4 grid gap-3" />}
          <h3 className="mt-6 font-bold">{t("connSteps")}</h3>
          <ol className="mt-2 grid list-decimal gap-2 ps-5 text-sm">{steps.map((k) => <li key={k}>{t(k)}</li>)}</ol>
          {s.domain_records?.length > 0 && (
            <>
              <h3 className="mt-6 font-bold">{t("dnsRecords")}</h3>
              <ul className="mt-2 grid gap-2 text-xs" dir="ltr">{s.domain_records.map((r, i) => <li key={i} className="rounded-lg bg-mist p-2 break-all"><b>{r.type}</b> {r.name} — {r.value} <i>({r.status})</i></li>)}</ul>
            </>
          )}
          {sched && (
            <div className="mt-6" data-testid="scheduler">
              <h3 className="font-bold">{t("schedTitle")}</h3>
              <p className="mt-1 text-sm">{sched.scheduled && sched.configured ? t("schedOn") : !sched.scheduled ? t("schedNoCron") : t("schedNoSecret")}</p>
              {sched.last_call && <p className="mt-1 text-xs text-ink-soft">{t("schedLast", { status: String(sched.last_call.status ?? "—"), date: format.dateTime(new Date(sched.last_call.at), { dateStyle: "short", timeStyle: "short" }) })}</p>}
              <p className="mt-1 text-xs text-ink-soft">{t("schedDaily")}</p>
            </div>
          )}
          <h3 className="mt-6 font-bold">{t("sendingTitle")}</h3>
          <p className="mt-1 text-sm">{s.sending_enabled ? t("sendingOn") : t("sendingOff")}</p>
          {canEdit && (status === "connected" || s.sending_enabled
            ? <EmailForm action={setSending} submit={s.sending_enabled ? t("turnOff") : t("turnOn")} ok={t("toggled")} className="mt-3 grid gap-3" variant={s.sending_enabled ? "danger" : "primary"}>
                <input type="hidden" name="on" value={String(!s.sending_enabled)} /></EmailForm>
            : <p className="mt-2 text-sm text-ink-soft">{t("sendingNeedsConnection")}</p>)}
        </section>
        <section className={card}>
          <h2 className="text-lg font-bold">{t("senders")}</h2>
          {canEdit ? (
            <EmailForm action={saveSettings} submit={t("saveSettings")} ok={t("settingsSaved")} className="mt-4 grid gap-3">
              <TextField name="domain" label={t("domain")} defaultValue={s.domain ?? ""} dir="ltr" placeholder="tunnel.co.il" />
              {["notifications", "orders", "billing", "marketing", "support", "security"].map((k) => (
                <TextField key={k} name={`from_${k}`} label={t(`f_from_${k}`)} defaultValue={s[`from_${k}`]} dir="ltr" required />
              ))}
              <TextField name="reply_to" type="email" label={t("replyTo")} defaultValue={s.reply_to} dir="ltr" required />
              <TextField name="support_phone" label={t("supportPhone")} defaultValue={s.support_phone} dir="ltr" />
              <TextField name="rate_per_minute" type="number" min={1} max={600} label={t("ratePerMinute")} defaultValue={String(s.rate_per_minute)} required />
            </EmailForm>
          ) : (
            <dl className="mt-4 grid gap-2 text-sm" dir="ltr">{["domain", "from_notifications", "reply_to"].map((k) => <div key={k}><dt className="text-ink-soft">{k}</dt><dd>{s[k] ?? "—"}</dd></div>)}</dl>
          )}
        </section>
      </div>
    );
  } else {
    const { data } = await supabase.from("audit_logs").select("id, action, entity_id, data, created_at, actor:profiles(full_name, email)").like("action", "email.%").order("created_at", { ascending: false }).limit(150);
    const rows = (data ?? []) as unknown as { id: string; action: string; entity_id: string; data: Record<string, unknown>; created_at: string; actor: { full_name: string | null; email: string } | null }[];
    body = rows.length === 0 ? <p className="mt-6 rounded-[20px] bg-cream p-6 text-ink-soft">{t("auditEmpty")}</p> : (
      <ul className="mt-6 divide-y divide-line rounded-[20px] bg-paper ring-1 ring-line" data-testid="audit">
        {rows.map((r) => (
          <li key={r.id} className="grid gap-1 px-4 py-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <span><b>{t.has(`a_${r.action.replace(".", "_")}`) ? t(`a_${r.action.replace(".", "_")}`) : r.action}</b> <span dir="ltr" className="text-ink-soft">{r.entity_id}{r.data?.locale ? ` · ${r.data.locale}` : ""}{r.data?.version ? ` · v${r.data.version}` : ""}</span></span>
            <span className="text-ink-soft">{r.actor?.full_name ?? r.actor?.email} · {format.dateTime(new Date(r.created_at), { dateStyle: "short", timeStyle: "short" })}</span>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="text-[clamp(1.8rem,4vw,2.4rem)] font-extrabold tracking-[-0.01em]">{t("title")}</h1>
      <p className="mt-1 max-w-2xl text-ink-soft">{t("sub")}</p>
      <div className="mt-4">{banner}</div>
      <nav aria-label={t("title")} className="mt-5 flex gap-2 overflow-x-auto pb-1">{TABS.map(tabLink)}</nav>
      {body}
    </div>
  );
}
