import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { buttonClass } from "@/components/ui/button";
import { Notice, StatusPill } from "@/components/ui/notice";
import { AcceptQuote, QuoteForm } from "@/components/orders/quote-forms";
import { closeRequest, withdrawQuote } from "@/lib/actions/orders";
import { getCategoryTree } from "@/lib/data/catalog";
import { localName } from "@/lib/domain/localized";
import { shekel, withVat } from "@/lib/domain/pricing";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Quote = { id: string; vendor_org_id: string; price: number; vat_exempt: boolean; lead_days: number; deliverables: string; revisions: number | null;
  source_files: boolean; usage_rights: string | null; valid_until: string; status: string; created_at: string };

export default async function RequestPage({ params }: { params: Promise<{ locale: Locale; org: string; id: string }> }) {
  const { locale, org, id } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const { data: r } = await supabase.from("quote_requests").select("*").eq("id", id).maybeSingle();
  if (!r) notFound();
  const isBuyer = r.buyer_org_id === ws.id;
  const { data: qd } = await supabase.from("quotes").select("*").eq("request_id", id).order("price");
  const quotes = (qd ?? []) as Quote[];
  const mine = quotes.find((q) => q.vendor_org_id === ws.id);
  const { data: names } = await supabase.rpc("org_display_names", { p_ids: [r.buyer_org_id, ...quotes.map((q) => q.vendor_org_id)] });
  const name = new Map(((names ?? []) as { id: string; name: string; slug: string }[]).map((n) => [n.id, n]));
  const { data: canQ } = !isBuyer ? await supabase.rpc("can_quote", { p_request: id, p_vendor: ws.id }) : { data: false };
  const t = await getTranslations("orders");
  const format = await getFormatter();
  const tree = await getCategoryTree();
  const cat = tree.flatMap((top) => [top, ...top.children]).find((c) => c.id === r.category_id);
  const valid = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);
  const money = (a: number) => <span dir="ltr">{shekel(a, locale)}</span>;

  return (
    <div className="mx-auto max-w-6xl">
      <Link href={`/app/${ws.slug}/requests?tab=${isBuyer ? "mine" : "incoming"}`} className="text-sm font-semibold text-tunnel hover:underline">← {t("requests")}</Link>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4 border-b-2 border-ink pb-5">
        <div>
          <h1 className="display text-4xl sm:text-5xl">{r.title}</h1>
          <p className="mt-2 text-ink-soft">{cat ? localName(cat, locale) : ""} · {name.get(r.buyer_org_id)?.name}
            {r.needed_by ? ` · ${t("by", { date: format.dateTime(new Date(r.needed_by), { dateStyle: "medium" }) })}` : ""}</p>
        </div>
        <StatusPill status={r.status === "open" ? "pending" : r.status === "awarded" ? "approved" : "none"}>{t(`rfq_${r.status}`)}</StatusPill>
      </div>

      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_1.4fr]">
        <section>
          <h2 className="text-xl font-extrabold">{t("brief")}</h2>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
            {(r.budget_min || r.budget_max) && (<><dt className="text-ink-soft">{t("budget")}</dt><dd>{r.budget_min ? money(r.budget_min) : "—"} – {r.budget_max ? money(r.budget_max) : "—"}</dd></>)}
            {Object.entries((r.brief ?? {}) as Record<string, unknown>).map(([k, v]) => (
              <div key={k} className="contents"><dt className="text-ink-soft" dir="ltr">{k}</dt><dd className="whitespace-pre-line">{Array.isArray(v) ? v.join(", ") : String(v)}</dd></div>
            ))}
          </dl>
          {isBuyer && r.status === "open" && can("orders.purchase") && (
            <form action={closeRequest} className="mt-6"><input type="hidden" name="id" value={r.id} /><button className={buttonClass("ghost", "sm")}>{t("closeRfq")}</button></form>
          )}
        </section>

        <section>
          {isBuyer ? (
            <>
              <h2 className="text-xl font-extrabold">{t("quotesCompare", { count: quotes.length })}</h2>
              {quotes.length === 0 ? <p className="mt-3 text-ink-soft">{t("noQuotesYet")}</p> : (
                <div className="mt-4 overflow-x-auto rounded-[var(--radius-field)] ring-1 ring-line">
                  <table className="w-full min-w-[640px] bg-sheet text-[0.95rem]">
                    <thead className="bg-paper text-sm"><tr>
                      {["vendor", "priceWithVat", "leadTimeDays", "revisions", "sourceFiles", "validUntil", ""].map((k) => <th key={k} scope="col" className="p-3 text-start font-semibold">{k ? t(k) : ""}</th>)}
                    </tr></thead>
                    <tbody>
                      {quotes.map((q, i) => (
                        <tr key={q.id} className="border-t border-line align-top">
                          <td className="p-3"><Link href={`/v/${name.get(q.vendor_org_id)?.slug}`} className="font-bold hover:text-tunnel">{name.get(q.vendor_org_id)?.name}</Link>
                            {i === 0 && quotes.length > 1 && <span className="ms-2 rounded-full bg-ok/12 px-2 py-0.5 text-xs font-semibold text-ok">{t("lowest")}</span>}
                            <p className="mt-1 max-w-[34ch] whitespace-pre-line text-sm text-ink-soft">{q.deliverables}</p>
                            {q.usage_rights && <p className="text-sm text-ink-soft">{t("usageRights")}: {q.usage_rights}</p>}</td>
                          <td className="p-3 font-bold">{money(withVat(q.price, q.vat_exempt))}<p className="text-xs font-normal text-ink-soft">{q.vat_exempt ? t("vatExempt") : `${t("beforeVat")} ${shekel(q.price, locale)}`}</p></td>
                          <td className="p-3">{q.lead_days}</td>
                          <td className="p-3">{q.revisions ?? "—"}</td>
                          <td className="p-3">{q.source_files ? "✓" : "—"}</td>
                          <td className={`p-3 ${q.valid_until < today ? "text-bad" : ""}`}>{format.dateTime(new Date(q.valid_until), { dateStyle: "medium" })}</td>
                          <td className="p-3">{q.status === "submitted" && r.status === "open" && q.valid_until >= today && can("orders.purchase")
                            ? <AcceptQuote quoteId={q.id} orgSlug={ws.slug} /> : <span className="text-sm">{t(`quote_${q.status}`)}</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <>
              <h2 className="mb-4 text-xl font-extrabold">{mine ? t("yourQuote") : t("sendQuote")}</h2>
              {mine && (
                <div className="mb-6 grid gap-2 rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line">
                  <p className="text-2xl font-black">{money(mine.price)} <span className="text-sm font-normal text-ink-soft">{mine.vat_exempt ? t("vatExempt") : t("beforeVat")}</span></p>
                  <p className="text-sm">{t(`quote_${mine.status}`)} · {t("leadDays", { count: mine.lead_days })}</p>
                  {mine.status === "submitted" && <form action={withdrawQuote}><input type="hidden" name="id" value={mine.id} /><button className={buttonClass("danger", "sm")}>{t("withdraw")}</button></form>}
                </div>
              )}
              {canQ ? <QuoteForm requestId={r.id} orgId={ws.id} defaultValid={valid} /> : !mine && <Notice tone="warn">{t("err_cannotQuote")}</Notice>}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
