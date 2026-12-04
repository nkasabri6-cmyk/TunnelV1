import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { Wordmark } from "@/components/brand/logo";
import { IconChevron } from "@/components/ui/icons";
import { Notice } from "@/components/ui/notice";
import { buttonClass } from "@/components/ui/button";
import { ResetForm, SwitchButton, SystemEnter } from "@/components/demo/demo-forms";
import { IS_DEMO } from "@/lib/demo/config";
import { DEMO_ACCOUNTS, DEMO_GROUPS } from "@/lib/demo/accounts";
import { EMPLOYEE_ROLES, SCENARIOS, SYSTEMS, UPCOMING, type DemoGroup } from "@/lib/demo/systems";
import { getProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/lib/actions/auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Demo Center", robots: { index: false, follow: false } };

const TONE = { blue: "bg-tunnel-tint", wine: "bg-wine-tint", cream: "bg-cream", ink: "bg-[#ECECEF]" } as const;

export default async function DemoCenter({ params, searchParams }: { params: Promise<{ locale: Locale }>; searchParams: Promise<{ reset?: string }> }) {
  if (!IS_DEMO) notFound();
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("demo");
  const profile = await getProfile();
  const me = DEMO_ACCOUNTS.find((a) => a.email === profile?.email);
  const supabase = await createClient();
  const { data: status } = await supabase.rpc("demo_status");
  const seededAt = (status as { seeded_at?: string } | null)?.seeded_at;
  const justReset = (await searchParams).reset === "1";
  const cards = (g: DemoGroup) => SYSTEMS.filter((s) => s.group === g).map((s) => (
    <li key={s.key} className="flex flex-col overflow-hidden rounded-[24px] bg-paper shadow-[var(--shadow-card)] ring-1 ring-line">
      <div className={`grid h-32 place-items-center ${TONE[s.tone]}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={s.art} alt="" className="h-28 w-auto" />
      </div>
      <div className="flex flex-1 flex-col gap-4 p-5">
        <div>
          <h3 className="text-xl font-extrabold">{s.name[locale]}</h3>
          <p className="mt-1 text-[0.95rem] text-ink-soft">{s.desc[locale]}</p>
        </div>
        <ul className="grid gap-1 text-[0.95rem]">
          {s.canTest.slice(0, 3).map((c) => <li key={c.he} className="flex gap-2"><span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-wine" />{c[locale]}</li>)}
        </ul>
        <div className="mt-auto grid gap-2">
          <SystemEnter roles={s.roles.map((r) => ({ account: r.account, label: r.label[locale] }))} landing={s.landing} systemName={s.name[locale]} />
          {s.scenario && (
            <Link href={`/demo/s/${s.scenario}`} className="inline-flex h-10 items-center justify-center gap-1 rounded-full font-semibold text-tunnel hover:bg-tunnel-tint">
              {t("scenario")}<IconChevron className="size-4" />
            </Link>
          )}
        </div>
      </div>
    </li>
  ));

  return (
    <main id="main" className="min-h-dvh bg-paper pb-24">
      {/* Header */}
      <section className="bg-ink text-paper">
        <div className="mx-auto max-w-[1240px] px-5 pt-8 pb-10 sm:px-8 sm:pt-12">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <span className="flex items-center gap-3 text-paper"><Wordmark className="h-7 w-auto" tone="dark" /><span className="rounded-full bg-wine px-3 py-1 text-sm font-bold">Demo Center</span></span>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-paper/80">{me ? t("youNow", { name: me.name[locale] }) : t("nobody")}</span>
              {profile && <form action={signOut}><button className={buttonClass("inverse", "sm")}>{t("signOut")}</button></form>}
            </div>
          </div>
          <h1 className="mt-8 max-w-[18ch] text-[clamp(2.1rem,6vw,3.6rem)] font-black leading-[1.02]">{t("title")}</h1>
          <p className="mt-4 max-w-[62ch] text-lg text-paper/80">{t("intro")}</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link href="/demo/brand" className="inline-flex h-10 items-center gap-1 rounded-full bg-accent px-4 text-sm font-bold text-on-accent">{(await getTranslations("brandLab"))("title")}<IconChevron className="size-4" /></Link>
            <Link href="/demo/emails" className="inline-flex h-10 items-center gap-1 rounded-full bg-paper/10 px-4 text-sm font-bold text-paper">{(await getTranslations("demoEmails"))("title")}<IconChevron className="size-4" /></Link>
          </div>
          <ol className="mt-7 grid gap-3 sm:grid-cols-3">
            {(["how1", "how2", "how3"] as const).map((k, i) => (
              <li key={k} className="flex items-center gap-3 rounded-[18px] bg-paper/8 p-4 font-semibold">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-paper text-ink">{i + 1}</span>{t(k)}
              </li>
            ))}
          </ol>
          <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-1 text-sm text-paper/70">
            {(["safe1", "safe2", "safe3"] as const).map((k) => <li key={k}>· {t(k)}</li>)}
          </ul>
        </div>
      </section>

      <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
        {justReset && <div className="mt-6"><Notice tone="ok">{t("resetDone")}</Notice></div>}

        <Group id="market" title={t("grpMarket")} sub={t("grpMarketSub")}>
          <ul className="grid gap-5 md:grid-cols-2">{cards("market")}</ul>
        </Group>
        <Group id="business" title={t("grpBusiness")} sub={t("grpBusinessSub")}>
          <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{cards("business")}</ul>
        </Group>
        <Group id="employee" title={t("grpEmployee")} sub={t("grpEmployeeSub")}>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {EMPLOYEE_ROLES.map((r) => {
              const a = DEMO_ACCOUNTS.find((x) => x.key === r.account);
              return (
                <li key={r.account} className="flex flex-col gap-3 rounded-[20px] bg-cream p-4">
                  <span><span className="block text-lg font-extrabold">{r.role[locale]}</span><span className="block text-sm text-ink-soft">{r.where[locale]}</span></span>
                  <div className="mt-auto"><SwitchButton account={r.account} current={me?.key === r.account} label={`${t("enterAs")}: ${a?.name[locale] ?? r.account}`} text={t("enter")} /></div>
                </li>
              );
            })}
          </ul>
          <Link href="/demo/s/employee" className="mt-3 inline-flex h-10 items-center gap-1 rounded-full px-1 font-semibold text-tunnel">{t("scenario")}: {SCENARIOS.find((x) => x.key === "employee")?.title[locale]}<IconChevron className="size-4" /></Link>
        </Group>
        <Group id="more" title={t("grpMore")}>
          <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {cards("more")}
            {UPCOMING.map((u) => (
              <li key={u.name.en} className="flex flex-col gap-2 rounded-[24px] border-2 border-dashed border-line p-5">
                <span className="w-fit rounded-full bg-cream px-3 py-1 text-xs font-bold">{t("comingSoon")}</span>
                <h3 className="text-xl font-extrabold">{u.name[locale]}</h3>
                <p className="text-[0.95rem] text-ink-soft">{u.desc[locale]}</p>
              </li>
            ))}
          </ul>
        </Group>

        {/* Scenarios */}
        <section aria-labelledby="scenarios" className="mt-14">
          <h2 id="scenarios" className="text-[1.7rem] font-extrabold">{t("scenarios")}</h2>
          <p className="mt-1 max-w-[66ch] text-ink-soft">{t("scenariosIntro")}</p>
          <ul className="mt-5 grid gap-3 sm:grid-cols-2">
            {SCENARIOS.map((sc) => (
              <li key={sc.key}>
                <Link href={`/demo/s/${sc.key}`} className="flex items-center gap-4 rounded-[20px] bg-cream p-4 hover:bg-cream-deep">
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold">{sc.title[locale]}</span>
                    <span className="block text-sm text-ink-soft">{sc.goal[locale]}</span>
                  </span>
                  <span className="shrink-0 rounded-full bg-paper px-3 py-1 text-sm font-semibold">{t("steps", { count: sc.steps.length })}</span>
                  <IconChevron className="size-4 shrink-0" />
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {/* Every account */}
        <details id="accounts" className="mt-14 rounded-[24px] ring-1 ring-line">
          <summary className="cursor-pointer list-none p-5"><h2 className="inline text-lg font-extrabold">{t("allAccounts")} ({DEMO_ACCOUNTS.length})</h2></summary>
          <div className="grid gap-8 px-5 pb-5 lg:grid-cols-2">
            {DEMO_GROUPS.map((g) => (
              <div key={g.key}>
                <h3 className="border-b border-line pb-2 font-bold">{g.name[locale]}</h3>
                <ul className="divide-y divide-line">
                  {DEMO_ACCOUNTS.filter((a) => a.group === g.key).map((a) => (
                    <li key={a.key} className="flex items-center gap-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">{a.name[locale]}</p>
                        <p className="text-sm text-ink-soft">{a.desc[locale]}</p>
                      </div>
                      <SwitchButton account={a.key} current={me?.key === a.key} label={`${t("enterAs")}: ${a.name[locale]}`} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </details>

        <Link href="/demo/status" className="mt-4 flex items-center justify-between rounded-[24px] p-5 font-extrabold ring-1 ring-line hover:bg-cream">{t("statusPage")}<IconChevron className="size-4" /></Link>

        <section aria-labelledby="reset" className="mt-4 rounded-[24px] p-5 ring-1 ring-bad/30 sm:p-6">
          <h2 id="reset" className="text-lg font-extrabold">{t("resetTitle")}</h2>
          <p className="mt-1 text-ink-soft">{t("resetBody")}</p>
          {seededAt && <p className="mt-1 text-sm text-ink-soft">{t("lastReset", { when: new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jerusalem" }).format(new Date(seededAt)) })}</p>}
          <ResetForm />
        </section>
      </div>
    </main>
  );
}

function Group({ id, title, sub, children }: { id: string; title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={`g-${id}`} className="mt-12">
      <h2 id={`g-${id}`} className="text-[1.7rem] font-extrabold">{title}</h2>
      {sub && <p className="mt-1 text-ink-soft">{sub}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}
