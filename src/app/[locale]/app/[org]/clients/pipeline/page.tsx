import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { CCForm } from "@/components/client-center/cc-form";
import { ClientsNav } from "@/components/client-center/nav";
import { SelectField, TextField } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { moveDeal, saveDeal } from "@/lib/actions/client-center";
import { contactLabel, getContactOptions } from "@/lib/data/biz";
import { hasClientCenter } from "@/lib/data/features";
import { israelToday } from "@/lib/domain/dates";
import { shekelFmt } from "@/lib/domain/documents";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const OPEN = ["new", "qualified", "proposal", "negotiation"] as const;
const ALL = [...OPEN, "won", "lost"] as const;
const PROB: Record<string, number> = { new: 10, qualified: 25, proposal: 50, negotiation: 75, won: 100, lost: 0 };
type Deal = { id: string; title: string; value: number; stage: string; probability: number | null; expected_close: string | null; closed_at: string | null; contact_id: string; contacts: { name: string; company: string | null } | null };

export default async function PipelinePage({ params }: { params: Promise<{ locale: Locale; org: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("cc");
  const format = await getFormatter();
  if (!(await hasClientCenter())) notFound();
  if (!can("clients.view")) return <Notice tone="warn">{t("noAccess")}</Notice>;
  const supabase = await createClient();
  const today = israelToday();
  const monthStart = `${today.slice(0, 7)}-01`;
  const [deals, contacts] = await Promise.all([
    supabase.from("deals").select("id,title,value,stage,probability,expected_close,closed_at,contact_id,contacts(name,company)").eq("org_id", ws.id)
      .or(`stage.in.(new,qualified,proposal,negotiation),closed_at.gte.${monthStart}`).order("expected_close", { nullsFirst: false }).limit(400),
    can("clients.manage") ? getContactOptions(ws.id, ["lead", "client"]) : Promise.resolve([]),
  ]);
  const rows = (deals.data ?? []) as unknown as Deal[];
  const money = (a: number) => shekelFmt(a, locale);
  const open = rows.filter((d) => (OPEN as readonly string[]).includes(d.stage));
  const pipeline = open.reduce((s, d) => s + d.value, 0);
  const weighted = Math.round(open.reduce((s, d) => s + d.value * ((d.probability ?? PROB[d.stage]) / 100), 0));
  const wonMonth = rows.filter((d) => d.stage === "won").reduce((s, d) => s + d.value, 0);
  const manage = can("clients.manage");
  const day = (d: string) => format.dateTime(new Date(d), { day: "numeric", month: "short", timeZone: "UTC" });
  return (
    <div className="mx-auto max-w-[96rem]">
      <h1 className="display text-4xl text-tunnel [overflow-wrap:anywhere] sm:text-5xl">{t("pipelineTitle")}</h1>
      <p className="mt-3 max-w-[70ch] text-ink-soft">{t("pipelineIntro")}</p>
      <ClientsNav slug={ws.slug} active="pipeline" />
      <section className="mt-8 grid gap-4 sm:grid-cols-3 [&>*]:min-w-0" data-testid="pipeline-summary">
        <div className="rounded-[var(--radius-panel)] bg-tunnel p-5 text-paper"><p className="text-paper/75">{t("openPipeline")}</p><p className="mt-1 text-3xl font-extrabold tabular-nums" data-pipeline={pipeline}>{money(pipeline)}</p></div>
        <div className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line"><p className="text-sm text-ink-soft">{t("weighted")}</p><p className="mt-1 text-2xl font-bold tabular-nums">{money(weighted)}</p></div>
        <div className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line"><p className="text-sm text-ink-soft">{t("wonThisMonth")}</p><p className="mt-1 text-2xl font-bold tabular-nums text-ok" data-won={wonMonth}>{money(wonMonth)}</p></div>
      </section>

      <div className="mt-8 grid gap-4 md:grid-cols-3 xl:grid-cols-6 [&>*]:min-w-0" data-testid="pipeline">
        {ALL.map((st) => {
          const list = rows.filter((d) => d.stage === st);
          return (
            <section key={st} className={`rounded-[20px] p-3 ${st === "won" ? "bg-ok/8" : st === "lost" ? "bg-ink/5" : "bg-sheet ring-1 ring-line"}`} data-stage={st}>
              <h2 className="flex items-baseline justify-between gap-2 px-1 font-extrabold">
                <span>{t(`st_${st}`)}</span><span className="text-sm font-semibold tabular-nums text-ink-soft">{money(list.reduce((s, d) => s + d.value, 0))}</span>
              </h2>
              {(OPEN as readonly string[]).includes(st) && <p className="px-1 text-xs text-ink-soft">{t("probability", { pct: PROB[st] })}</p>}
              <ul className="mt-3 grid gap-2">
                {list.length === 0 && <li className="px-1 text-sm text-ink-soft">{t("emptyStage")}</li>}
                {list.map((d) => (
                  <li key={d.id} className="rounded-[14px] bg-paper p-3 ring-1 ring-line" data-deal={d.title}>
                    <p className="font-semibold leading-snug">{d.title}</p>
                    <Link href={`/app/${ws.slug}/clients/${d.contact_id}`} className="block truncate text-sm text-tunnel hover:underline">{d.contacts ? contactLabel(d.contacts) : "—"}</Link>
                    <p className="mt-1 flex flex-wrap justify-between gap-x-2 text-sm">
                      <span className="font-bold tabular-nums">{money(d.value)}</span>
                      {d.expected_close && !d.closed_at && <span className={d.expected_close < today ? "font-semibold text-bad" : "text-ink-soft"}>{day(d.expected_close)}</span>}
                    </p>
                    {manage && (
                      <CCForm action={moveDeal} submit={t("move")} size="sm" variant="quiet" className="mt-2 grid gap-2">
                        <input type="hidden" name="id" value={d.id} />
                        <select name="stage" defaultValue={d.stage} aria-label={t("stage")} className="h-9 w-full min-w-0 rounded-[var(--radius-field)] border border-line bg-sheet px-2 text-sm">
                          {ALL.map((s) => <option key={s} value={s}>{t(`st_${s}`)}</option>)}
                        </select>
                      </CCForm>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      {manage && (
        <section className="mt-12 max-w-3xl" aria-labelledby="nd">
          <h2 id="nd" className="text-2xl font-extrabold">{t("newDeal")}</h2>
          {contacts.length === 0 ? <p className="mt-3 text-ink-soft">{t("needContact")}</p> : (
            <CCForm action={saveDeal} submit={t("saveDeal")} className="mt-4 grid gap-3" testId="deal-form" reset>
              <input type="hidden" name="org" value={ws.id} />
              <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
                <TextField name="title" label={t("dealTitle")} required minLength={2} maxLength={160} />
                <SelectField name="contact" label={t("contact")} required defaultValue="">
                  <option value="" disabled>—</option>{contacts.map((c) => <option key={c.id} value={c.id}>{contactLabel(c)}</option>)}
                </SelectField>
                <TextField name="value" label={t("dealValue")} inputMode="decimal" />
                <TextField name="expected" type="date" label={t("expectedClose")} />
                <SelectField name="stage" label={t("stage")} defaultValue="new">{OPEN.map((s) => <option key={s} value={s}>{t(`st_${s}`)}</option>)}</SelectField>
              </div>
            </CCForm>
          )}
        </section>
      )}
    </div>
  );
}
