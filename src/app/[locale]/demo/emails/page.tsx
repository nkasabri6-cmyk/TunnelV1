import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { PreviewFrame } from "@/components/email/forms";
import { IS_DEMO } from "@/lib/demo/config";
import { TEMPLATE_META } from "@/lib/email/catalog";
import { DEFAULT_CONTENT } from "@/lib/email/defaults";
import { renderEmail, samplePayload, type Locale as EmailLocale } from "@/lib/email/render";
import { SITE_URL } from "@/lib/supabase/env";
import { getBrand } from "@/lib/brand";

export const metadata: Metadata = { title: "Email gallery", robots: { index: false, follow: false } };
const LOCALES = ["he", "ar", "en"] as const;
const NAMES = { he: "עברית", ar: "العربية", en: "English" };

/** Demo Center: every email template rendered with realistic sample data. Nothing is sent from here. */
export default async function DemoEmails({ params, searchParams }: { params: Promise<{ locale: Locale }>; searchParams: Promise<{ k?: string; l?: string }> }) {
  if (!IS_DEMO) notFound();
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const t = await getTranslations("demoEmails");
  const tc = await getTranslations("emailCenter");
  const meta = TEMPLATE_META.find((m) => m.key === sp.k) ?? TEMPLATE_META[0];
  const l = ((LOCALES as readonly string[]).includes(sp.l ?? "") ? sp.l : locale) as EmailLocale;
  const r = renderEmail({ locale: l, content: DEFAULT_CONTENT[meta.key][l], payload: samplePayload(l), brand: { siteUrl: SITE_URL, supportEmail: "support@tunnel.co.il", version: (await getBrand()).version },
    marketing: meta.marketing, category: meta.category, unsubscribeUrl: meta.marketing ? `${SITE_URL}/unsubscribe` : null });
  const cats = [...new Set(TEMPLATE_META.map((m) => m.category))];
  return (
    <main id="main" className="mx-auto max-w-7xl px-5 pt-8 pb-24">
      <Link href="/demo" className="text-sm font-semibold text-tunnel underline">Demo Center</Link>
      <h1 className="mt-3 text-[clamp(1.8rem,4vw,2.4rem)] font-extrabold">{t("title")}</h1>
      <p className="mt-1 text-ink-soft">{t("sub", { n: TEMPLATE_META.length })}</p>
      <div className="mt-6 grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        <nav aria-label={t("pick")} className="max-h-[80vh] overflow-y-auto rounded-[20px] bg-paper p-3 ring-1 ring-line">
          {cats.map((c) => (
            <div key={c} className="mb-3">
              <p className="px-2 py-1 text-xs font-bold text-ink-soft">{tc(`cat_${c}`)}</p>
              <ul>{TEMPLATE_META.filter((m) => m.category === c).map((m) => (
                <li key={m.key}><Link href={`/demo/emails?k=${m.key}&l=${l}`} aria-current={m.key === meta.key ? "page" : undefined} dir="ltr"
                  className={`block truncate rounded-lg px-2 py-1.5 text-sm ${m.key === meta.key ? "bg-ink font-semibold text-paper" : "hover:bg-mist"}`}>{m.key}</Link></li>
              ))}</ul>
            </div>
          ))}
        </nav>
        <div className="grid content-start gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">{t("lang")}:</span>
            {LOCALES.map((x) => (
              <Link key={x} href={`/demo/emails?k=${meta.key}&l=${x}`} aria-current={x === l ? "page" : undefined}
                className={`rounded-full px-4 py-1.5 text-sm font-semibold ring-1 ${x === l ? "bg-ink text-paper ring-ink" : "ring-line hover:ring-ink"}`}>{NAMES[x]}</Link>
            ))}
            {meta.essential && <span className="rounded-full bg-tunnel-tint px-3 py-1 text-xs font-semibold text-tunnel">{tc("essential")}</span>}
            {meta.marketing && <span className="rounded-full bg-warn/12 px-3 py-1 text-xs font-semibold text-warn">{tc("marketing")}</span>}
          </div>
          <p className="rounded-[14px] bg-mist px-4 py-3 text-sm" dir={l === "en" ? "ltr" : "rtl"} data-testid="gallery-subject"><b>{r.subject}</b><span className="text-ink-soft"> — {r.preheader}</span></p>
          <PreviewFrame html={r.html} title={r.subject} />
        </div>
      </div>
    </main>
  );
}
