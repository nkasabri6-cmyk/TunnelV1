import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { PrintButton } from "@/components/biz/print-button";
import { Notice } from "@/components/ui/notice";
import { shekelFmt, type DocLine } from "@/lib/domain/documents";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export default async function PrintDocumentPage({ params }: { params: Promise<{ locale: Locale; org: string; id: string }> }) {
  const { locale, org, id } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("biz");
  const format = await getFormatter();
  if (!can("orders.view") && !can("finance.view")) return <Notice tone="warn">{t("noAccess")}</Notice>;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const { data: d } = await supabase.from("biz_documents").select("*, contacts(name,company,email,phone,tax_id,address)").eq("id", id).eq("org_id", ws.id).maybeSingle();
  if (!d) notFound();
  const money = (a: number) => shekelFmt(a, locale);
  const date = (s: string) => format.dateTime(new Date(s), { dateStyle: "long" });
  const items = d.items as DocLine[];
  const c = d.contacts as { name: string; company: string | null; email: string | null; phone: string | null; tax_id: string | null; address: string | null } | null;

  return (
    <div className="mx-auto max-w-[52rem]">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/app/${ws.slug}/documents/${d.id}`} className="text-sm font-semibold text-tunnel hover:underline">{t("backToEdit")}</Link>
        <PrintButton label={t("print")} />
      </div>
      <article className="relative overflow-hidden rounded-[var(--radius-panel)] bg-white p-10 shadow-[0_1px_0_var(--color-line),0_20px_60px_-30px_rgb(22_26_74/0.35)] print:rounded-none print:p-0 print:shadow-none">
        <svg aria-hidden viewBox="0 0 400 400" className="pointer-events-none absolute -end-24 -top-24 size-72 text-tunnel/8 print:hidden">
          <path d="M40 360 C 80 140, 220 40, 380 30" fill="none" stroke="currentColor" strokeWidth="46" strokeLinecap="round" />
        </svg>
        <header className="relative flex flex-wrap items-start justify-between gap-6 border-b-4 border-tunnel pb-6">
          <div>
            <p className="text-3xl font-extrabold text-tunnel">{ws.name}</p>
          </div>
          <div className="text-end">
            <p className="text-sm font-semibold text-ink-soft">{t(`doc_${d.kind}`)}</p>
            <p className="text-4xl font-extrabold tabular-nums text-ink">{d.number}</p>
            <p className="mt-1 text-sm text-ink-soft">{date(d.issue_date)}</p>
            {d.valid_until && <p className="text-sm text-ink-soft">{t("validUntil")}: {date(d.valid_until)}</p>}
          </div>
        </header>

        {c && (
          <section className="relative mt-6">
            <p className="text-sm font-semibold text-ink-soft">{t("billTo")}</p>
            <p className="text-lg font-bold">{c.name}{c.company && ` · ${c.company}`}</p>
            <p className="text-sm text-ink-soft">{[c.tax_id && `${t("taxId")} ${c.tax_id}`, c.address, c.phone, c.email].filter(Boolean).join(" · ")}</p>
          </section>
        )}

        <table className="relative mt-8 w-full">
          <thead className="border-b border-line text-sm text-ink-soft">
            <tr><th className="py-2 text-start font-medium">{t("lineDescription")}</th><th className="w-20 py-2 text-end font-medium">{t("qty")}</th>
              <th className="w-28 py-2 text-end font-medium">{t("unitPrice")}</th><th className="w-32 py-2 text-end font-medium">{t("lineTotal")}</th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {items.map((l, i) => (
              <tr key={i}><td className="py-3">{l.description}</td><td className="py-3 text-end tabular-nums">{format.number(l.qty)}</td>
                <td className="py-3 text-end tabular-nums">{money(l.unit_price)}</td><td className="py-3 text-end font-semibold tabular-nums">{money(Math.round(l.qty * l.unit_price))}</td></tr>
            ))}
          </tbody>
        </table>

        <dl className="relative ms-auto mt-6 grid w-full max-w-72 gap-1.5 tabular-nums">
          {d.discount > 0 && <div className="flex justify-between"><dt>{t("discountShort")}</dt><dd>−{money(d.discount)}</dd></div>}
          <div className="flex justify-between"><dt>{t("subtotal")}</dt><dd>{money(d.subtotal)}</dd></div>
          <div className="flex justify-between"><dt>{d.vat_exempt ? t("vatExemptShort") : t("vat18")}</dt><dd>{money(d.vat)}</dd></div>
          <div className="mt-2 flex justify-between rounded-[10px] bg-tunnel px-3 py-2 text-xl font-extrabold text-paper"><dt>{t("total")}</dt><dd>{money(d.total)}</dd></div>
        </dl>

        {d.notes && <p className="relative mt-8 whitespace-pre-wrap text-sm">{d.notes}</p>}
        <footer className="relative mt-10 border-t border-line pt-4 text-xs text-ink-soft">
          {d.kind === "invoice_record" ? t("printFooterInvoice", { ref: d.external_ref ?? "—" }) : t("printFooterNotInvoice")}
        </footer>
      </article>
    </div>
  );
}
