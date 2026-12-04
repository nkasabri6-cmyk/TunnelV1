import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { CCForm } from "@/components/client-center/cc-form";
import { TextField } from "@/components/ui/field";
import { portalApprove, portalQuote, portalSign } from "@/lib/actions/client-center";
import type { UsageRow } from "@/lib/client-center";
import { shekelFmt } from "@/lib/domain/documents";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };
type Line = { description: string; qty: number; unit_price: number };
type P = {
  business: { name: string; logo: string | null; slug: string }; client: { name: string; company: string | null }; brands: { name: string; colors: string[] }[]; month: string;
  quotes: { id: string; number: number; status: string; issue_date: string; valid_until: string | null; items: Line[]; subtotal: number; vat: number; total: number; notes: string | null }[];
  invoices: { number: number; issue_date: string; due_date: string | null; total: number; paid: number; status: string }[];
  contracts: { id: string; title: string; status: string; starts_on: string; ends_on: string | null; monthly_fee: number | null; terms: string | null; signed_name: string | null; signed_at: string | null }[];
  plans: { id: string; title: string; items: UsageRow[]; waiting: { id: string; item: string; qty: number; note: string | null }[] }[];
};

/** A business's private portal for one client: quotes to approve, contracts to sign, work to approve, balances and reports. */
export default async function Portal({ params, searchParams }: { params: Promise<{ locale: Locale; token: string }>; searchParams: Promise<{ done?: string }> }) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  const [t, format] = await Promise.all([getTranslations("cc"), getFormatter()]);
  const done = (await searchParams).done;
  const supabase = await createClient();
  const { data, error } = /^pt_[a-f0-9]{64}$/.test(token) ? await supabase.rpc("portal_get", { p_token: token }) : { data: null, error: null };
  const p = (error ? null : data) as P | null;
  const money = (a: number) => shekelFmt(Number(a), locale);
  const day = (d: string) => format.dateTime(new Date(d), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  if (!p) return <main id="main" className="mx-auto max-w-3xl px-5 py-16"><p className="rounded-[16px] bg-cream p-5 font-semibold" data-testid="portal-invalid">{t("portalInvalid")}</p></main>;
  const openQuotes = p.quotes.filter((q) => q.status === "sent");
  const toSign = p.contracts.filter((k) => k.status === "sent" && k.terms);
  const waiting = p.plans.flatMap((pl) => pl.waiting.map((w) => ({ ...w, plan: pl.title, label: pl.items.find((i) => i.item_key === w.item)?.label ?? w.item })));
  const owed = p.invoices.reduce((s, i) => s + (i.status === "paid" ? 0 : Number(i.total) - Number(i.paid)), 0);
  const accent = p.brands[0]?.colors?.[0];
  return (
    <main id="main" className="mx-auto max-w-4xl px-5 py-10 sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-6" style={accent ? { borderColor: accent } : undefined}>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink-soft">{t("portalOf", { business: p.business.name })}</p>
          <h1 className="text-3xl font-extrabold" data-testid="portal-client">{p.client.company ?? p.client.name}</h1>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {p.business.logo && <img src={p.business.logo} alt={p.business.name} className="h-12 w-auto object-contain" />}
      </header>
      {done && <p role="status" className="mt-6 rounded-[16px] bg-ok/10 p-4 font-semibold text-ok" data-testid="portal-done">{t(`pd_${done}`)}</p>}

      <section className="mt-8 grid gap-4 sm:grid-cols-3 [&>*]:min-w-0">
        <div className="rounded-[16px] bg-sheet p-4 ring-1 ring-line"><p className="text-sm text-ink-soft">{t("pWaitingYou")}</p><p className="mt-1 text-2xl font-extrabold" data-waiting={openQuotes.length + toSign.length + waiting.length}>{openQuotes.length + toSign.length + waiting.length}</p></div>
        <div className="rounded-[16px] bg-sheet p-4 ring-1 ring-line"><p className="text-sm text-ink-soft">{t("pOpenBalance")}</p><p className="mt-1 text-2xl font-extrabold tabular-nums">{money(owed)}</p></div>
        <Link href={`/portal/${token}/report`} className="rounded-[16px] bg-tunnel p-4 text-paper hover:bg-tunnel/90"><p className="text-sm text-paper/75">{t("pReport")}</p><p className="mt-1 text-lg font-extrabold">{t("pOpenReport")}</p></Link>
      </section>

      {openQuotes.length > 0 && (
        <section className="mt-10" aria-labelledby="q">
          <h2 id="q" className="text-2xl font-extrabold">{t("pQuotes")}</h2>
          <ul className="mt-4 grid gap-4">
            {openQuotes.map((q) => (
              <li key={q.id} className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line" data-quote={q.number}>
                <div className="flex flex-wrap justify-between gap-2"><h3 className="text-lg font-extrabold">{t("quoteNo", { n: q.number })}</h3>{q.valid_until && <span className="text-sm text-ink-soft">{t("validUntil", { date: day(q.valid_until) })}</span>}</div>
                <ul className="mt-3 divide-y divide-line border-y border-line text-sm">
                  {q.items.map((l, i) => <li key={i} className="flex justify-between gap-3 py-2"><span>{l.description}{l.qty !== 1 ? ` × ${l.qty}` : ""}</span><span className="tabular-nums">{money(l.qty * l.unit_price)}</span></li>)}
                </ul>
                <p className="mt-2 text-end text-sm tabular-nums">{t("subtotalVat", { sub: money(q.subtotal), vat: money(q.vat) })}</p>
                <p className="text-end text-xl font-extrabold tabular-nums">{money(q.total)}</p>
                {q.notes && <p className="mt-2 whitespace-pre-line text-sm text-ink-soft">{q.notes}</p>}
                <div className="mt-4 grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
                  <CCForm action={portalQuote} submit={t("acceptQuote")} className="grid gap-2" testId={`accept-${q.number}`}>
                    <input type="hidden" name="token" value={token} /><input type="hidden" name="doc" value={q.id} /><input type="hidden" name="decision" value="accepted" />
                    <TextField id={`qa-${q.id}`} name="name" label={t("fullName")} required minLength={2} maxLength={120} />
                  </CCForm>
                  <details className="self-end"><summary className="cursor-pointer text-sm font-semibold text-wine">{t("rejectQuote")}</summary>
                    <CCForm action={portalQuote} submit={t("rejectQuote")} variant="quiet" className="mt-2 grid gap-2">
                      <input type="hidden" name="token" value={token} /><input type="hidden" name="doc" value={q.id} /><input type="hidden" name="decision" value="rejected" />
                      <TextField id={`qr-${q.id}`} name="name" label={t("fullName")} required minLength={2} maxLength={120} />
                    </CCForm>
                  </details>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {toSign.length > 0 && (
        <section className="mt-10" aria-labelledby="k">
          <h2 id="k" className="text-2xl font-extrabold">{t("pContracts")}</h2>
          {toSign.map((k) => (
            <article key={k.id} className="mt-4 rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line" data-sign={k.title}>
              <h3 className="text-lg font-extrabold">{k.title}</h3>
              <p className="text-sm text-ink-soft">{day(k.starts_on)}{k.ends_on ? ` – ${day(k.ends_on)}` : ""}{k.monthly_fee ? ` · ${money(k.monthly_fee)} ${t("plusVat")}` : ""}</p>
              <p className="mt-3 max-h-72 overflow-y-auto whitespace-pre-line rounded-[12px] bg-paper p-4 text-sm leading-relaxed ring-1 ring-line" dir="auto">{k.terms}</p>
              <CCForm action={portalSign} submit={t("signNow")} className="mt-4 grid gap-3">
                <input type="hidden" name="token" value={token} /><input type="hidden" name="contract" value={k.id} /><input type="hidden" name="decision" value="sign" />
                <TextField id={`ks-${k.id}`} name="name" label={t("fullName")} required minLength={2} maxLength={120} />
                <label className="flex items-start gap-2"><input type="checkbox" name="agree" required className="mt-1 size-4 accent-tunnel" /><span>{t("agreeTerms")}</span></label>
              </CCForm>
              <p className="mt-2 text-xs text-ink-soft">{t("signNotice")}</p>
            </article>
          ))}
        </section>
      )}

      {waiting.length > 0 && (
        <section className="mt-10" aria-labelledby="w">
          <h2 id="w" className="text-2xl font-extrabold">{t("pApproveWork")}</h2>
          <ul className="mt-4 grid gap-3">
            {waiting.map((w) => (
              <li key={w.id} className="flex flex-wrap items-end justify-between gap-3 rounded-[16px] bg-sheet p-4 ring-1 ring-line" data-work={w.label}>
                <div className="min-w-0"><p className="font-semibold">{w.label} × {Number(w.qty)}</p><p className="text-sm text-ink-soft">{w.plan}{w.note ? ` · ${w.note}` : ""}</p></div>
                <CCForm action={portalApprove} submit={t("approve")} size="sm" className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="token" value={token} /><input type="hidden" name="usage" value={w.id} />
                  <TextField id={`wa-${w.id}`} name="name" label={t("fullName")} required minLength={2} maxLength={120} />
                </CCForm>
              </li>
            ))}
          </ul>
        </section>
      )}

      {p.plans.length > 0 && (
        <section className="mt-10" aria-labelledby="pl">
          <h2 id="pl" className="text-2xl font-extrabold">{t("pThisMonth")}</h2>
          {p.plans.map((pl) => (
            <div key={pl.id} className="mt-4 rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line">
              <h3 className="font-extrabold">{pl.title}</h3>
              <ul className="mt-3 grid gap-3">
                {pl.items.map((i) => {
                  const used = Number(i.done) + Number(i.approved) + Number(i.pending);
                  return (
                    <li key={i.item_key} data-portal-item={i.label}>
                      <div className="flex justify-between gap-2 text-sm"><span className="font-semibold">{i.label}</span><span className="tabular-nums">{t("ofIncluded", { used, inc: Number(i.included) })}</span></div>
                      <div className="mt-1 h-2 rounded-full bg-line"><div className={`h-full rounded-full ${Number(i.overage) ? "bg-bad" : "bg-tunnel"}`} style={{ width: `${Math.min(100, (used / Math.max(1, Number(i.included))) * 100)}%` }} /></div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>
      )}

      {p.invoices.length > 0 && (
        <section className="mt-10" aria-labelledby="inv">
          <h2 id="inv" className="text-2xl font-extrabold">{t("pInvoices")}</h2>
          <ul className="mt-4 divide-y divide-line border-y border-line text-sm">
            {p.invoices.map((i) => (
              <li key={i.number} className="flex flex-wrap justify-between gap-2 py-3">
                <span>{t("invoiceRecord", { n: i.number })} · {day(i.issue_date)}{i.due_date && i.status !== "paid" ? ` · ${t("dueBy", { date: day(i.due_date) })}` : ""}</span>
                <span className="tabular-nums font-semibold">{i.status === "paid" ? t("paidFull") : t("leftToPay", { amount: money(Number(i.total) - Number(i.paid)) })}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-ink-soft">{t("notTax")}</p>
        </section>
      )}

      {p.contracts.some((k) => k.status === "signed") && (
        <section className="mt-10" aria-labelledby="sk">
          <h2 id="sk" className="text-2xl font-extrabold">{t("pSigned")}</h2>
          <ul className="mt-4 grid gap-2 text-sm">{p.contracts.filter((k) => k.status === "signed").map((k) => <li key={k.id}>{k.title} · {t("signedShort", { name: k.signed_name ?? "", date: day(k.signed_at!) })}</li>)}</ul>
        </section>
      )}
      <footer className="mt-14 text-xs text-ink-soft">{t("portalFooter")}</footer>
    </main>
  );
}
