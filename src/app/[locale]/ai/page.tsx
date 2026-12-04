import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { buttonClass } from "@/components/ui/button";
import { notFound } from "next/navigation";
import { hasAiConnections } from "@/lib/data/features";

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "integrations" });
  return { title: t("mTitle"), description: t("mSub") };
}

/** Marketing page: what connecting Claude / ChatGPT to TUNNEL does — with the limits stated plainly. */
export default async function AiPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!(await hasAiConnections())) notFound();
  const t = await getTranslations("integrations");
  return (
    <>
      <SiteHeader />
      <main id="main" className="pb-24">
        <section className="mx-auto max-w-[1100px] px-5 pt-14 sm:px-8 sm:pt-20">
          <p className="tn-label text-sm font-semibold text-tunnel">Claude · ChatGPT · MCP</p>
          <h1 className="tn-marquee mt-3 max-w-[18ch] text-[clamp(2.4rem,7vw,4.4rem)] font-extrabold leading-[1.02] tracking-[-0.02em]">{t("mTitle")}</h1>
          <p className="mt-5 max-w-[60ch] text-lg text-ink-soft">{t("mSub")}</p>
          <Link href="/app" className={`${buttonClass("primary", "lg")} mt-8`}>{t("mCta")}</Link>
        </section>
        <section className="mx-auto mt-16 grid max-w-[1100px] gap-4 px-5 sm:grid-cols-2 sm:px-8" aria-label={t("mTitle")}>
          {(["m1", "m2", "m3", "m4"] as const).map((k) => (
            <div key={k} className="rounded-[24px] p-6 ring-1 ring-line">
              <h2 className="tn-short text-xl font-extrabold">{t(`${k}t`)}</h2>
              <p className="mt-2 text-ink-soft">{t(`${k}b`)}</p>
            </div>
          ))}
        </section>
        <section className="mx-auto mt-16 max-w-[1100px] px-5 sm:px-8" aria-labelledby="ex">
          <h2 id="ex" className="tn-short text-2xl font-extrabold">{t("mExamples")}</h2>
          <ul className="mt-5 grid gap-3 sm:grid-cols-2">
            {(["mEx1", "mEx2", "mEx3", "mEx4"] as const).map((k) => (
              <li key={k} className="rounded-[20px] bg-sky/50 p-5 text-lg font-semibold text-cassis">“{t(k)}”</li>
            ))}
          </ul>
          <p className="mt-6 max-w-[70ch] text-sm text-ink-soft">{t("privacyNote")} {t("nd_ai")}</p>
        </section>
      </main>
    </>
  );
}
