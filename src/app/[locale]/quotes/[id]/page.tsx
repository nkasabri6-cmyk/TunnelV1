import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { IconArrowBack, IconCheck, IconStar } from "@/components/ui/icons";
import { AcceptQuote } from "@/components/orders/quote-forms";
import { buyerWorkspaces } from "@/lib/data/customer";
import { getCategoryTree } from "@/lib/data/catalog";
import { localName } from "@/lib/domain/localized";
import { shekel, withVat } from "@/lib/domain/pricing";
import { mediaUrl } from "@/lib/media";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { VendorCardData } from "@/components/feed/feed";

export const metadata: Metadata = { robots: { index: false } };
type Quote = { id: string; vendor_org_id: string; price: number; vat_exempt: boolean; lead_days: number; deliverables: string; revisions: number | null;
  source_files: boolean; usage_rights: string | null; valid_until: string; status: string };
type Field = { key: string; type: string; label: Record<string, string>; choices?: { value: string; label: Record<string, string> }[] };

/** Customer app: one request, its brief in plain words, and the offers side by side as cards (no tables on phones). */
export default async function QuoteRequest({ params }: { params: Promise<{ locale: Locale; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  await requireProfile(locale, `/quotes/${id}`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const ws = await buyerWorkspaces();
  const { data: r } = await supabase.from("quote_requests").select("*").eq("id", id).maybeSingle();
  const buyer = r && ws.find((w) => w.id === r.buyer_org_id);
  if (!r || !buyer) notFound();
  const [{ data: qd }, { data: brief }, tree, t, to, format] = await Promise.all([
    supabase.from("quotes").select("*").eq("request_id", id).neq("status", "withdrawn").order("price").returns<Quote[]>(),
    supabase.rpc("brief_for_category", { p_category: r.category_id }),
    getCategoryTree(), getTranslations("quotes"), getTranslations("orders"), getFormatter(),
  ]);
  const quotes = qd ?? [];
  const { data: cards } = quotes.length ? await supabase.rpc("vendor_cards", { p_ids: quotes.map((q) => q.vendor_org_id) }) : { data: [] };
  const vendor = new Map(((cards ?? []) as VendorCardData[]).map((v) => [v.id, v]));
  const cat = tree.flatMap((c) => [c, ...c.children]).find((c) => c.id === r.category_id);
  const fields = ((brief as { fields?: Field[] } | null)?.fields ?? []);
  const label = (f: Field) => f.label?.[locale] ?? f.label?.he ?? f.key;
  const show = (f: Field | undefined, v: unknown) => {
    const one = (x: unknown) => f?.choices?.find((c) => c.value === x)?.label?.[locale] ?? String(x);
    return Array.isArray(v) ? v.map(one).join(", ") : one(v);
  };
  const entries = Object.entries((r.brief ?? {}) as Record<string, unknown>).filter(([, v]) => v !== "" && v != null && !(Array.isArray(v) && !v.length));
  const today = new Date().toISOString().slice(0, 10);
  const open = r.status === "open";
  const cheapest = quotes.length > 1 ? quotes[0].id : null;
  const fastest = quotes.length > 1 ? [...quotes].sort((a, b) => a.lead_days - b.lead_days)[0].id : null;
  const best = quotes.length > 1 ? [...quotes].sort((a, b) => Number(vendor.get(b.vendor_org_id)?.rating ?? 0) - Number(vendor.get(a.vendor_org_id)?.rating ?? 0))[0] : null;
  const topRated = best && vendor.get(best.vendor_org_id)?.rating ? best.id : null;
  const money = (a: number) => <span dir="ltr">{shekel(a, locale)}</span>;

  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-4xl px-5 pt-5 pb-24 sm:px-8">
        <Link href="/quotes" className="inline-flex items-center gap-1 text-sm font-semibold text-tunnel hover:underline"><IconArrowBack className="size-4" />{t("title")}</Link>
        <h1 className="mt-3 text-[clamp(1.7rem,5vw,2.4rem)] font-extrabold leading-tight tracking-[-0.01em]">{r.title}</h1>
        <p className="mt-1 text-ink-soft">{cat ? localName(cat, locale) : ""}{r.needed_by ? ` · ${to("by", { date: format.dateTime(new Date(r.needed_by), { dateStyle: "medium" }) })}` : ""}</p>

        <section aria-labelledby="offers" className="mt-6">
          <h2 id="offers" className="text-xl font-extrabold">{open ? t("offers", { count: quotes.length }) : t(`st_${r.status}`)}</h2>
          {quotes.length === 0 && <p className="mt-2 rounded-[20px] bg-cream p-5 text-ink-soft">{t("waiting")}</p>}
          <ul className="mt-4 grid gap-4 md:grid-cols-2">
            {quotes.map((q) => {
              const v = vendor.get(q.vendor_org_id);
              const logo = mediaUrl(v?.logo);
              const can = open && q.status === "submitted" && q.valid_until >= today;
              const badges = [q.id === cheapest && t("cheapest"), q.id === fastest && t("fastest"), q.id === topRated && t("topRated")].filter(Boolean) as string[];
              return (
                <li key={q.id} className={`flex flex-col gap-4 rounded-[24px] bg-paper p-5 ring-1 ${q.status === "accepted" ? "ring-2 ring-ok" : "ring-line"} shadow-[var(--shadow-card)]`}>
                  <div className="flex items-center gap-3">
                    {logo
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={logo} alt="" className="size-12 rounded-[14px]" />
                      : <span aria-hidden className="grid size-12 place-items-center rounded-[14px] bg-mist text-lg font-bold text-ink">{v?.name?.[0]}</span>}
                    <div className="min-w-0 flex-1">
                      <Link href={`/v/${v?.slug}`} className="block truncate font-bold hover:text-tunnel">{v?.name}</Link>
                      {v?.rating ? <span className="inline-flex items-center gap-1 text-sm"><IconStar className="size-4 text-wine" />{Number(v.rating).toFixed(1)} <span className="text-ink-soft">({v.reviews})</span></span>
                        : <span className="text-sm text-ink-soft">{t("noReviews")}</span>}
                    </div>
                  </div>
                  {badges.length > 0 && <p className="flex flex-wrap gap-1.5">{badges.map((b) => <span key={b} className="rounded-full bg-wine-tint px-2.5 py-0.5 text-xs font-bold text-wine">{b}</span>)}</p>}
                  <div>
                    <p className="text-3xl font-black">{money(withVat(q.price, q.vat_exempt))}</p>
                    <p className="text-sm text-ink-soft">{q.vat_exempt ? to("vatExempt") : `${to("beforeVat")} ${shekel(q.price, locale)}`}</p>
                  </div>
                  <ul className="grid gap-1.5 text-[0.95rem]">
                    <li>{to("leadDays", { count: q.lead_days })}</li>
                    {q.revisions != null && <li>{t("revisions", { count: q.revisions })}</li>}
                    {q.source_files && <li className="flex items-center gap-1.5"><IconCheck className="size-4 text-ok" />{t("sourceFiles")}</li>}
                    {q.usage_rights && <li>{to("usageRights")}: {q.usage_rights}</li>}
                    <li className={q.valid_until < today ? "font-semibold text-bad" : "text-ink-soft"}>{t("validUntil", { date: format.dateTime(new Date(q.valid_until), { dateStyle: "medium" }) })}</li>
                  </ul>
                  <p className="whitespace-pre-line rounded-[14px] bg-canvas p-3 text-[0.95rem]">{q.deliverables}</p>
                  <div className="mt-auto">
                    {can ? <AcceptQuote quoteId={q.id} orgSlug={buyer.slug} customer label={`${to("acceptQuote")}: ${v?.name ?? ""}`} />
                      : <p className="text-sm font-semibold text-ink-soft">{to(`quote_${q.status}`)}</p>}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <details className="mt-8 rounded-[20px] bg-cream p-5" open={quotes.length === 0}>
          <summary className="cursor-pointer text-lg font-extrabold">{t("yourBrief")}</summary>
          <dl className="mt-3 grid gap-3">
            {(r.budget_min || r.budget_max) && <div><dt className="text-sm text-ink-soft">{to("budget")}</dt><dd className="font-semibold">{r.budget_min ? money(r.budget_min) : "—"} – {r.budget_max ? money(r.budget_max) : "—"}</dd></div>}
            {entries.map(([k, v]) => {
              const f = fields.find((x) => x.key === k);
              return <div key={k}><dt className="text-sm text-ink-soft">{f ? label(f) : t("notes")}</dt><dd className="whitespace-pre-line font-semibold">{show(f, v)}</dd></div>;
            })}
          </dl>
        </details>
      </main>
    </>
  );
}
