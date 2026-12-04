import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { ClientHeader, loadClient } from "@/components/client-center/header";
import { ClientReport, type Report } from "@/components/client-center/report";
import { PrintButton } from "@/components/client-center/print-button";
import { Notice } from "@/components/ui/notice";
import { hasClientCenter } from "@/lib/data/features";
import { israelToday } from "@/lib/domain/dates";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const shift = (m: string, by: number) => { const [y, mo] = m.split("-").map(Number); return new Date(Date.UTC(y, mo - 1 + by, 1)).toISOString().slice(0, 7); };

export default async function ClientReportPage({ params, searchParams }: { params: Promise<{ locale: Locale; org: string; id: string }>; searchParams: Promise<{ m?: string }> }) {
  const { locale, org, id } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("cc");
  if (!(await hasClientCenter())) notFound();
  if (!can("clients.view")) return <Notice tone="warn">{t("noAccess")}</Notice>;
  const c = await loadClient(ws.id, id);
  const q = (await searchParams).m;
  const month = q && /^\d{4}-(0[1-9]|1[0-2])$/.test(q) ? q : israelToday().slice(0, 7);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("client_report", { p_contact: c.id, p_month: `${month}-01` });
  const base = `/app/${ws.slug}/clients/${c.id}/report`;
  return (
    <div className="mx-auto max-w-4xl">
      <ClientHeader slug={ws.slug} c={c} active="report" />
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-2">
          <Link href={`${base}?m=${shift(month, -1)}`} className="inline-flex h-9 items-center rounded-full px-3 ring-1 ring-line hover:bg-ink/5" aria-label={t("prevMonth")}>‹</Link>
          <Link href={`${base}?m=${shift(month, 1)}`} className="inline-flex h-9 items-center rounded-full px-3 ring-1 ring-line hover:bg-ink/5" aria-label={t("nextMonth")}>›</Link>
        </div>
        <PrintButton label={t("print")} />
      </div>
      <p className="mt-3 text-sm text-ink-soft print:hidden">{t("reportHint")}</p>
      <div className="mt-6">{error || !data ? <Notice tone="warn">{t("e_failed")}</Notice> : <ClientReport r={data as Report} locale={locale} />}</div>
    </div>
  );
}
