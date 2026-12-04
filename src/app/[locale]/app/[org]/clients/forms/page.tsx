import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { ClientsNav } from "@/components/client-center/nav";
import { LeadFormEditor, UtmBuilder } from "@/components/leads/forms";
import { Notice } from "@/components/ui/notice";
import { hasLeadForms } from "@/lib/data/features";
import { shekelFmt } from "@/lib/domain/documents";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Form = { id: string; slug: string; title: string; intro: string | null; thank_you: string | null; deal_title: string | null; ask_email: boolean; ask_message: boolean; active: boolean };
type Conv = { source: string; campaign: string; leads: number; won: number; won_value: number; rate: number };

/** Lead forms, tracked links and what each source brought in. */
export default async function LeadForms({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ d?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("leads");
  if (!(await hasLeadForms())) notFound();
  if (!can("clients.view")) return <Notice tone="warn">{(await getTranslations("cc"))("noAccess")}</Notice>;
  const days = [30, 90, 365].includes(Number((await searchParams).d)) ? Number((await searchParams).d) : 30;
  const to = new Date(); const from = new Date(Date.now() - days * 86400000);
  const iso = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(d);  // YYYY-MM-DD, Israel time
  const supabase = await createClient();
  const [{ data: fs }, { data: cv }, { data: cost }] = await Promise.all([
    supabase.from("lead_forms").select("*").eq("org_id", ws.id).order("created_at"),
    supabase.rpc("lead_conversions", { p_org: ws.id, p_from: iso(from), p_to: iso(to) }),
    supabase.rpc("marketing_cost_summary", { p_org: ws.id, p_from: iso(from), p_to: iso(to) }),
  ]);
  const forms = (fs ?? []) as Form[]; const conv = (cv ?? []) as Conv[];
  const c = (cost ?? { spend: 0, won: 0, leads: 0 }) as { spend: number; won: number; leads: number };
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://tunnel.co.il";
  const manage = can("clients.manage");
  const input = "h-10 rounded-[10px] border border-line bg-paper px-3";
  const fields = (f?: Form) => (
    <>
      <input type="hidden" name="org" value={ws.id} />{f && <input type="hidden" name="id" value={f.id} />}
      <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
        <label className="grid gap-1 text-sm font-semibold">{t("title")}<input name="title" required minLength={2} maxLength={120} defaultValue={f?.title} className={input} /></label>
        <label className="grid gap-1 text-sm font-semibold">{t("slug")}<input name="slug" required dir="ltr" maxLength={40} pattern="[a-z0-9]+(-[a-z0-9]+)*" defaultValue={f?.slug} className={input} /></label>
        <label className="grid gap-1 text-sm font-semibold">{t("dealTitle")}<input name="deal_title" maxLength={120} defaultValue={f?.deal_title ?? ""} className={input} /></label>
        <label className="grid gap-1 text-sm font-semibold">{t("thankYou")}<input name="thank_you" maxLength={300} defaultValue={f?.thank_you ?? ""} className={input} /></label>
      </div>
      <label className="grid gap-1 text-sm font-semibold">{t("intro")}<textarea name="intro" rows={3} maxLength={1000} defaultValue={f?.intro ?? ""} className="rounded-[10px] border border-line bg-paper p-3" /></label>
      <div className="flex flex-wrap gap-4 text-sm font-semibold">
        <label className="flex items-center gap-2"><input type="checkbox" name="ask_email" defaultChecked={f?.ask_email ?? true} className="size-4" />{t("askEmail")}</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="ask_message" defaultChecked={f?.ask_message ?? true} className="size-4" />{t("askMessage")}</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={f?.active ?? true} className="size-4" />{t("active")}</label>
      </div>
    </>
  );
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="display text-4xl text-tunnel [overflow-wrap:anywhere] sm:text-5xl">{t("pageTitle")}</h1>
      <p className="mt-3 max-w-[70ch] text-ink-soft">{t("pageLead")}</p>
      <ClientsNav slug={ws.slug} active="forms" />

      <section className="mt-8" aria-labelledby="conv-h" data-testid="conversions">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="conv-h" className="text-2xl font-extrabold">{t("convTitle")}</h2>
          <nav className="flex gap-1" aria-label={t("period")}>{[30, 90, 365].map((d) => <Link key={d} href={`/app/${ws.slug}/clients/forms?d=${d}`} aria-current={d === days ? "page" : undefined} className={`rounded-full px-3 py-1 text-sm font-semibold ${d === days ? "bg-ink text-paper" : "ring-1 ring-line"}`}>{t("days", { n: d })}</Link>)}</nav>
        </div>
        <dl className="mt-4 grid gap-3 sm:grid-cols-4">
          <div className="rounded-[16px] bg-sheet p-4 ring-1 ring-line"><dt className="text-sm text-ink-soft">{t("kLeads")}</dt><dd className="text-2xl font-extrabold">{c.leads}</dd></div>
          <div className="rounded-[16px] bg-sheet p-4 ring-1 ring-line"><dt className="text-sm text-ink-soft">{t("kWon")}</dt><dd className="text-2xl font-extrabold">{c.won}</dd></div>
          <div className="rounded-[16px] bg-sheet p-4 ring-1 ring-line"><dt className="text-sm text-ink-soft">{t("kSpend")}</dt><dd className="text-2xl font-extrabold" dir="ltr">{shekelFmt(c.spend, locale)}</dd></div>
          <div className="rounded-[16px] bg-sheet p-4 ring-1 ring-line" data-testid="cac"><dt className="text-sm text-ink-soft">{t("kCac")}</dt><dd className="text-2xl font-extrabold" dir="ltr">{c.won > 0 && c.spend > 0 ? shekelFmt(Math.round(c.spend / c.won), locale) : "—"}</dd></div>
        </dl>
        <p className="mt-2 text-xs text-ink-soft">{t("cacHint")}</p>
        {conv.length === 0 ? <p className="mt-4 text-ink-soft">{t("noLeads")}</p> : (
          <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[32rem] text-start text-sm">
            <thead><tr className="border-b border-line text-ink-soft"><th className="py-2 text-start">{t("source")}</th><th className="text-start">{t("campaign")}</th><th className="text-start">{t("kLeads")}</th><th className="text-start">{t("kWon")}</th><th className="text-start">{t("rate")}</th><th className="text-start">{t("wonValue")}</th></tr></thead>
            <tbody>{conv.map((r) => (
              <tr key={r.source + r.campaign} className="border-b border-line" data-source={r.source}>
                <td className="py-2 font-semibold" dir="ltr">{r.source}</td><td dir="ltr">{r.campaign}</td><td>{r.leads}</td><td>{r.won}</td><td>{r.rate}%</td><td dir="ltr">{shekelFmt(r.won_value, locale)}</td>
              </tr>))}</tbody>
          </table></div>
        )}
      </section>

      <section className="mt-12" aria-labelledby="forms-h">
        <h2 id="forms-h" className="text-2xl font-extrabold">{t("formsTitle")}</h2>
        {forms.length === 0 && <p className="mt-3 text-ink-soft">{t("noForms")}</p>}
        <ul className="mt-4 grid gap-4" data-testid="lead-forms">
          {forms.map((f) => {
            const url = `${site}/${locale}/f/${ws.slug}/${f.slug}`;
            return (
              <li key={f.id} data-form={f.slug} className="rounded-[20px] bg-sheet p-5 ring-1 ring-line">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-lg font-extrabold">{f.title}</p>
                  <span className="flex items-center gap-2 text-sm">
                    <span className={`rounded-full px-2.5 py-0.5 font-semibold ${f.active ? "bg-ok/15 text-ok" : "bg-mist"}`}>{f.active ? t("live") : t("off")}</span>
                    <Link href={`/f/${ws.slug}/${f.slug}`} className="font-semibold text-tunnel underline">{t("open")}</Link>
                  </span>
                </div>
                <div className="mt-4"><h3 className="mb-2 text-sm font-bold">{t("utmTitle")}</h3><UtmBuilder base={url} /></div>
                {manage && <details className="mt-4"><summary className="cursor-pointer text-sm font-semibold text-tunnel">{t("edit")}</summary><div className="mt-3"><LeadFormEditor submit={t("save")}>{fields(f)}</LeadFormEditor></div></details>}
              </li>
            );
          })}
        </ul>
        {manage && <details className="mt-4 rounded-[20px] p-5 ring-1 ring-line" data-testid="new-form"><summary className="cursor-pointer font-bold text-tunnel">+ {t("newForm")}</summary><div className="mt-3"><LeadFormEditor submit={t("create")}>{fields()}</LeadFormEditor></div></details>}
      </section>
    </div>
  );
}
