import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { TextArea, TextField } from "@/components/ui/field";
import { buttonClass } from "@/components/ui/button";
import { CampaignForm } from "@/components/campaigns/form";
import { addLine, removeLine, saveLine, sendLine, setCampaignStatus } from "@/lib/actions/campaigns";
import { getCategoryTree } from "@/lib/data/catalog";
import { localName } from "@/lib/domain/localized";
import { shekel } from "@/lib/domain/pricing";
import { categoryArt } from "@/lib/media";
import { hasCampaigns } from "@/lib/data/features";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { robots: { index: false } };
type Row = { line_id: string; title: string; category_id: string; budget: number | null; due_on: string | null; depends_on: string | null; vendor_org_id: string | null; vendor_name: string | null;
  quote_request_id: string | null; quotes: number; best_quote: number | null; order_id: string | null; order_number: string | null; order_status: string | null; order_total: number | null };
type Line = { id: string; brief: string | null };

export default async function CampaignPage({ params }: { params: Promise<{ locale: Locale; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  await requireProfile(locale, `/campaigns/${id}`);
  if (!(await hasCampaigns())) notFound();
  const [t, format, tree] = await Promise.all([getTranslations("campaigns"), getFormatter(), getCategoryTree()]);
  const supabase = await createClient();
  const { data: c } = await supabase.from("buyer_campaigns").select("id, buyer_org_id, name, goal, budget, starts_on, ends_on, status, project_id").eq("id", id).maybeSingle();
  if (!c) notFound();
  const [{ data: ov }, { data: lineRows }] = await Promise.all([
    supabase.rpc("campaign_overview", { p_campaign: id }),
    supabase.from("campaign_lines").select("id, brief").eq("campaign_id", id),
  ]);
  const rows = (ov ?? []) as Row[];
  const briefs = new Map(((lineRows ?? []) as Line[]).map((l) => [l.id, l.brief]));
  const flat = tree.flatMap((x) => [x, ...x.children]);
  const cat = new Map(flat.map((x) => [x.id, x]));
  // suggested businesses per field: the stores listing in that field (real data only)
  const suggestions = new Map<string, { id: string; name: string }[]>();
  await Promise.all([...new Set(rows.filter((r) => !r.quote_request_id).map((r) => r.category_id))].map(async (catId) => {
    const { data } = await supabase.rpc("public_listings", { p_category: catId, p_vendor: null, p_limit: 40 });
    const seen = new Map<string, string>();
    for (const l of (data ?? []) as { vendor_id: string; vendor_name: string }[]) if (l.vendor_id !== c.buyer_org_id && !seen.has(l.vendor_id)) seen.set(l.vendor_id, l.vendor_name);
    suggestions.set(catId, [...seen].slice(0, 6).map(([vid, name]) => ({ id: vid, name })));
  }));
  const committed = rows.reduce((a, r) => a + (r.order_total ?? 0), 0);
  const left = (c.budget ?? 0) - committed;
  const money = (a: number) => <span dir="ltr">{shekel(a, locale)}</span>;
  const status = (r: Row) => r.order_id ? (r.order_status === "completed" ? t("s_done") : t("s_ordered")) : r.quote_request_id ? (r.quotes > 0 ? t("s_quotes", { n: r.quotes }) : t("s_waiting")) : t("s_draft");
  const tone = (r: Row) => r.order_id ? "bg-sauge-tint text-ink" : r.quote_request_id ? (r.quotes > 0 ? "bg-accent text-on-accent" : "bg-mist text-ink-soft") : "bg-mist text-ink-soft";
  const done = rows.filter((r) => r.order_id).length;
  const closed = c.status === "completed" || c.status === "cancelled";

  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-[1100px] px-5 pt-8 pb-24 sm:px-8">
        <Link href="/campaigns" className="text-sm font-semibold text-tunnel underline">{t("title")}</Link>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-[clamp(1.8rem,5vw,2.6rem)] font-extrabold leading-tight">{c.name}</h1>
            <p className="mt-1 text-ink-soft">{t(`st_${c.status}`)}{c.starts_on ? ` · ${format.dateTime(new Date(c.starts_on), { dateStyle: "medium" })}` : ""}{c.ends_on ? ` – ${format.dateTime(new Date(c.ends_on), { dateStyle: "medium" })}` : ""}</p>
            {c.goal && <p className="mt-3 max-w-[70ch]">{c.goal}</p>}
          </div>
          {!closed && (
            <div className="flex flex-wrap gap-2">
              <CampaignForm action={setCampaignStatus} submit={t("complete")} variant="quiet" size="sm" className="flex"><input type="hidden" name="id" value={c.id} /><input type="hidden" name="status" value="completed" /></CampaignForm>
              <CampaignForm action={setCampaignStatus} submit={t("cancel")} variant="ghost" size="sm" className="flex"><input type="hidden" name="id" value={c.id} /><input type="hidden" name="status" value="cancelled" /></CampaignForm>
            </div>
          )}
        </div>

        <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="campaign-summary">
          {c.budget != null && <div className="rounded-[18px] bg-cream p-4"><dt className="text-sm text-ink-soft">{t("budget")}</dt><dd className="text-xl font-extrabold">{money(c.budget)}</dd></div>}
          <div className="rounded-[18px] bg-cream p-4"><dt className="text-sm text-ink-soft">{t("budgetUsed")}</dt><dd className="text-xl font-extrabold" data-committed={committed}>{money(committed)}</dd></div>
          {c.budget != null && <div className={`rounded-[18px] p-4 ${left < 0 ? "bg-wine-tint" : "bg-cream"}`}><dt className="text-sm text-ink-soft">{left < 0 ? t("overBudget") : t("budgetLeft")}</dt><dd className="text-xl font-extrabold">{money(Math.abs(left))}</dd></div>}
          <div className="rounded-[18px] bg-cream p-4"><dt className="text-sm text-ink-soft">{t("progress")}</dt><dd className="text-xl font-extrabold">{done}/{rows.length}</dd></div>
        </dl>
        <p className="mt-3 text-sm text-ink-soft">{t("privacy")}</p>

        <h2 className="mt-10 text-xl font-extrabold">{t("lines")}</h2>
        <ol className="mt-4 grid gap-4" data-testid="lines">
          {rows.map((r, i) => {
            const category = cat.get(r.category_id);
            const top = category?.parent_id ? cat.get(category.parent_id) : category;
            const outdoor = top?.slug === "billboards" || category?.slug === "billboards";
            return (
              <li key={r.line_id} className="rounded-[22px] p-4 ring-1 ring-line sm:p-5" data-line={r.title}>
                <div className="flex flex-wrap items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={categoryArt(top?.slug ?? category?.slug)} alt="" className="size-12 rounded-[12px] bg-cream object-contain p-0.5" />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">{i + 1}. {r.title}</p>
                    <p className="text-sm text-ink-soft">{category ? localName(category, locale) : ""}{r.budget ? <> · {money(r.budget)}</> : null}{r.due_on ? ` · ${format.dateTime(new Date(r.due_on), { dateStyle: "medium" })}` : ""}{r.vendor_name ? ` · ${r.vendor_name}` : ""}</p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-sm font-semibold ${tone(r)}`} data-status>{status(r)}</span>
                </div>

                {r.order_id ? (
                  <div className="mt-3 flex flex-wrap items-center gap-3 text-sm"><span>{r.order_number} · {money(r.order_total ?? 0)}</span><Link href={`/orders/${r.order_id}`} className="font-semibold text-tunnel underline">{t("viewOrder")}</Link></div>
                ) : r.quote_request_id ? (
                  <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
                    {r.best_quote != null && <span>{t("bestOffer")}: <b>{money(r.best_quote)}</b></span>}
                    <Link href={`/quotes/${r.quote_request_id}`} className={buttonClass(r.quotes ? "primary" : "quiet", "sm")}>{t("compare")}</Link>
                  </div>
                ) : !closed && (
                  <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
                    <CampaignForm action={saveLine} submit={t("save")} variant="quiet" size="sm" className="grid gap-3">
                      <input type="hidden" name="id" value={r.line_id} />
                      <TextField name="title" label={t("lineTitle")} defaultValue={r.title} required minLength={2} maxLength={120} />
                      <TextArea name="brief" label={t("lineBrief")} defaultValue={briefs.get(r.line_id) ?? ""} rows={3} maxLength={2000} />
                      <div className="grid gap-3 sm:grid-cols-3">
                        <TextField name="budget" type="number" min="0" label={t("lineBudget")} defaultValue={r.budget != null ? String(r.budget / 100) : ""} />
                        <TextField name="due" type="date" label={t("due")} defaultValue={r.due_on ?? ""} />
                        <label className="grid gap-1.5 text-sm font-semibold">{t("after")}
                          <select name="after" defaultValue={r.depends_on ?? ""} className="h-11 rounded-[var(--radius-field)] border border-line bg-sheet px-3 font-normal">
                            <option value="">{t("none")}</option>{rows.filter((x) => x.line_id !== r.line_id).map((x) => <option key={x.line_id} value={x.line_id}>{x.title}</option>)}
                          </select></label>
                      </div>
                    </CampaignForm>
                    <div className="grid content-start gap-3 rounded-[18px] bg-cream p-4">
                      {outdoor && <p className="text-sm">{t("outdoorHint")} <Link href="/outdoor" className="font-semibold text-tunnel underline">{t("toMap")}</Link></p>}
                      <CampaignForm action={sendLine} submit={t("send")} className="grid gap-2" testId="send-line">
                        <input type="hidden" name="id" value={r.line_id} />
                        <fieldset className="grid gap-1.5">
                          <legend className="mb-1 text-sm font-semibold">{t("sendTo")}</legend>
                          {(suggestions.get(r.category_id) ?? []).map((v, j) => (
                            <label key={v.id} className="flex items-center gap-2 text-sm"><input type="radio" name="vendor" value={v.id} defaultChecked={j === 0} className="size-4 accent-[var(--color-tunnel)]" />{v.name}</label>
                          ))}
                          <label className="flex items-center gap-2 text-sm"><input type="radio" name="vendor" value="" defaultChecked={(suggestions.get(r.category_id) ?? []).length === 0} className="size-4 accent-[var(--color-tunnel)]" />{t("openMarket")}</label>
                        </fieldset>
                      </CampaignForm>
                      <CampaignForm action={removeLine} submit={t("remove")} variant="ghost" size="sm" className="flex"><input type="hidden" name="id" value={r.line_id} /></CampaignForm>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>

        {!closed && (
          <CampaignForm action={addLine} submit={t("addLine")} variant="quiet" className="mt-6 flex flex-wrap items-end gap-3">
            <input type="hidden" name="campaign" value={c.id} />
            <label className="grid gap-1.5 text-sm font-semibold">{t("category")}
              <select name="category" className="h-11 min-w-56 rounded-[var(--radius-field)] border border-line bg-sheet px-3 font-normal">
                {tree.map((top) => <optgroup key={top.id} label={localName(top, locale)}><option value={top.id}>{localName(top, locale)}</option>{top.children.map((s) => <option key={s.id} value={s.id}>{localName(s, locale)}</option>)}</optgroup>)}
              </select></label>
          </CampaignForm>
        )}
      </main>
    </>
  );
}
