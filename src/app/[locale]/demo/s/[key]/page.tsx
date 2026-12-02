import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { IconArrowBack } from "@/components/ui/icons";
import { ResetTicks, StepTick, SwitchButton } from "@/components/demo/demo-forms";
import { IS_DEMO } from "@/lib/demo/config";
import { DEMO_ACCOUNTS } from "@/lib/demo/accounts";
import { SCENARIOS, SYSTEMS, scenarioFor } from "@/lib/demo/systems";
import { getProfile } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Demo scenario", robots: { index: false, follow: false } };

export default async function Scenario({ params }: { params: Promise<{ locale: Locale; key: string }> }) {
  if (!IS_DEMO) notFound();
  const { locale, key } = await params;
  setRequestLocale(locale);
  const sc = scenarioFor(key);
  if (!sc) notFound();
  const t = await getTranslations("demo");
  const profile = await getProfile();
  const me = DEMO_ACCOUNTS.find((a) => a.email === profile?.email);
  const byKey = new Map(DEMO_ACCOUNTS.map((a) => [a.key, a]));
  const system = SYSTEMS.find((s) => s.key === sc.system);
  const others = SCENARIOS.filter((x) => x.key !== sc.key);

  return (
    <main id="main" className="min-h-dvh bg-paper pb-24">
      <section className="bg-cream">
        <div className="mx-auto max-w-[920px] px-5 pt-6 pb-8 sm:px-8">
          <Link href="/demo" className="inline-flex items-center gap-2 font-semibold text-tunnel"><IconArrowBack className="size-4" />{t("backToCenter")}</Link>
          <p className="mt-6 text-sm font-bold text-wine">{t("scenario")}{system ? ` · ${system.name[locale]}` : ""}</p>
          <h1 className="mt-1 text-[clamp(1.8rem,5vw,2.8rem)] font-black leading-[1.08]">{sc.title[locale]}</h1>
          <p className="mt-3 max-w-[60ch] text-lg text-ink-soft">{sc.goal[locale]}</p>
          <p className="mt-3 text-sm text-ink-soft">{t("scenariosIntro")}</p>
        </div>
      </section>
      <div className="mx-auto max-w-[920px] px-5 sm:px-8">
        <ol className="mt-8 grid gap-3">
          {sc.steps.map((st, i) => {
            const who = byKey.get(st.account);
            const name = who?.name[locale] ?? st.account;
            const here = me?.key === st.account;
            return (
              <li key={i} className="flex flex-wrap items-center gap-4 rounded-[20px] bg-paper p-4 shadow-[var(--shadow-card)] ring-1 ring-line sm:flex-nowrap">
                <StepTick scenario={sc.key} index={i} />
                <div className="min-w-0 flex-1 basis-[60%]">
                  <p className="font-semibold">{st.text[locale]}</p>
                  <p className="mt-0.5 text-sm text-ink-soft">{name}{here ? ` · ${t("youAreHere")}` : ""}</p>
                </div>
                <SwitchButton account={st.account} current={here} next={st.href} variant={i === 0 ? "primary" : "quiet"}
                  label={`${t("openStep", { name })} — ${i + 1}`} text={t("openStep", { name })} />
              </li>
            );
          })}
        </ol>
        <div className="mt-4"><ResetTicks scenario={sc.key} /></div>
        <h2 className="mt-12 text-xl font-extrabold">{t("scenarios")}</h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {others.map((o) => <li key={o.key}><Link href={`/demo/s/${o.key}`} className="inline-flex h-10 items-center rounded-full bg-cream px-4 font-semibold hover:bg-cream-deep">{o.title[locale]}</Link></li>)}
        </ul>
      </div>
    </main>
  );
}
