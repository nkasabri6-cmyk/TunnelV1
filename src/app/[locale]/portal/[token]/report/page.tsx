import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { ClientReport, type Report } from "@/components/client-center/report";
import { PrintButton } from "@/components/client-center/print-button";
import { israelToday } from "@/lib/domain/dates";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };
const shift = (m: string, by: number) => { const [y, mo] = m.split("-").map(Number); return new Date(Date.UTC(y, mo - 1 + by, 1)).toISOString().slice(0, 7); };

export default async function PortalReport({ params, searchParams }: { params: Promise<{ locale: Locale; token: string }>; searchParams: Promise<{ m?: string }> }) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("cc");
  const q = (await searchParams).m;
  const month = q && /^\d{4}-(0[1-9]|1[0-2])$/.test(q) ? q : israelToday().slice(0, 7);
  const supabase = await createClient();
  const { data, error } = /^pt_[a-f0-9]{64}$/.test(token) ? await supabase.rpc("portal_report", { p_token: token, p_month: `${month}-01` }) : { data: null, error: null };
  return (
    <main id="main" className="mx-auto max-w-4xl px-5 py-10 sm:px-8">
      {error || !data ? <p className="rounded-[16px] bg-cream p-5 font-semibold" data-testid="portal-invalid">{t("portalInvalid")}</p> : (
        <>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
            <Link href={`/portal/${token}`} className="font-semibold text-tunnel hover:underline">{t("backToPortal")}</Link>
            <div className="flex items-center gap-2">
              <Link href={`/portal/${token}/report?m=${shift(month, -1)}`} className="inline-flex h-9 items-center rounded-full px-3 ring-1 ring-line hover:bg-ink/5" aria-label={t("prevMonth")}>‹</Link>
              <Link href={`/portal/${token}/report?m=${shift(month, 1)}`} className="inline-flex h-9 items-center rounded-full px-3 ring-1 ring-line hover:bg-ink/5" aria-label={t("nextMonth")}>›</Link>
              <PrintButton label={t("print")} />
            </div>
          </div>
          <ClientReport r={data as Report} locale={locale} />
        </>
      )}
    </main>
  );
}
