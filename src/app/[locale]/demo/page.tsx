import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { IS_DEMO } from "@/lib/demo/config";
import { DEMO_ACCOUNTS, DEMO_GROUPS, type DemoAccount } from "@/lib/demo/accounts";
import readiness from "@/lib/demo/readiness.json";
import { getProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/lib/actions/auth";
import { buttonClass } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { ResetForm, SwitchButton } from "@/components/demo/demo-forms";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Demo Center", robots: { index: false, follow: false } };

const JOURNEY = [
  ["business_customer", "step_customer"], ["print_sales", "step_sales"], ["print_designer", "step_designer"],
  ["print_production", "step_production"], ["print_owner", "step_owner"],
] as const;

const KINDS = ["done", "built", "partial", "db", "external", "missing"] as const;
type Kind = (typeof KINDS)[number];
const BAR: Record<Kind, string> = {
  done: "bg-tunnel", built: "bg-tunnel/65", partial: "bg-tunnel/30", db: "bg-ink/20", external: "bg-warn/55", missing: "bg-line",
};
type Section = { id: string; title: string; total: number; counts: Record<Kind, number> };

const AVATAR: Record<string, string> = {
  platform: "bg-ink text-paper", customers: "bg-tunnel-tint text-tunnel", vendors: "bg-tunnel text-paper", staff: "bg-sheet text-ink ring-1 ring-line",
};

function initials(name: string) {
  return name.split(/\s+/).filter((w) => /^\p{L}/u.test(w)).slice(0, 2).map((w) => w[0]).join("");
}

function Avatar({ a, locale }: { a: DemoAccount; locale: Locale }) {
  return (
    <span aria-hidden className={`grid size-11 shrink-0 place-items-center rounded-full text-[0.95rem] font-bold ${AVATAR[a.group]}`}>
      {initials(a.name[locale])}
    </span>
  );
}

function Bar({ s, label }: { s: Pick<Section, "total" | "counts">; label: string }) {
  return (
    <div role="img" aria-label={label} className="flex h-2.5 w-full overflow-hidden rounded-full bg-line/40">
      {KINDS.map((k) => s.counts[k] > 0 && <span key={k} className={BAR[k]} style={{ width: `${(100 * s.counts[k]) / s.total}%` }} />)}
    </div>
  );
}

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
  const byKey = new Map(DEMO_ACCOUNTS.map((a) => [a.key, a]));

  const sections = readiness as Section[];
  const total = sections.reduce((n, s) => n + s.total, 0);
  const sum = (list: Section[]) => {
    const counts = Object.fromEntries(KINDS.map((k) => [k, list.reduce((n, s) => n + s.counts[k], 0)])) as Record<Kind, number>;
    return { counts, total: list.reduce((n, s) => n + s.total, 0) };
  };
  const parts = [
    { key: "partA", list: sections.filter((s) => !s.id.startsWith("X")) },
    { key: "partB", list: sections.filter((s) => s.id.startsWith("X")) },
  ] as const;

  return (
    <>
      <SiteHeader />
      <main id="main" className="pb-24">
        {/* control room */}
        <section className="bg-ink text-paper">
          <div className="mx-auto max-w-[1240px] px-5 pt-10 pb-12 sm:px-8 sm:pt-14">
            <h1 className="text-[clamp(2rem,6vw,3.4rem)] leading-[1.05] font-extrabold tracking-tight">{t("title")}</h1>
            <p className="mt-4 max-w-[62ch] text-lg leading-relaxed text-paper/80">{t("intro")}</p>
            <ul className="mt-6 grid gap-2 text-[0.95rem] text-paper/85 sm:grid-cols-3 sm:gap-4">
              {(["safe1", "safe2", "safe3"] as const).map((k) => (
                <li key={k} className="flex gap-2.5"><span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-paper/60" />{t(k)}</li>
              ))}
            </ul>
            <div className="mt-8 flex flex-wrap items-center gap-3 rounded-[var(--radius-panel)] bg-paper/8 p-4">
              <p className="min-w-0 flex-1 font-semibold">{me ? t("current", { name: me.name[locale] }) : t("notSigned")}</p>
              {profile && <form action={signOut}><button className={buttonClass("inverse", "sm")}>{t("signOut")}</button></form>}
            </div>
          </div>
        </section>

        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          {justReset && <div className="mt-6"><Notice tone="ok">{t("resetDone")}</Notice></div>}

          {/* the scenario: one real order seen by everyone who touched it */}
          <section aria-labelledby="journey" className="mt-12">
            <h2 id="journey" className="text-2xl font-extrabold sm:text-3xl">{t("journeyTitle")}</h2>
            <p className="mt-2 max-w-[66ch] text-ink-soft">{t("journeyIntro")}</p>
            <ol className="relative mt-8 grid gap-4 lg:grid-cols-5 lg:gap-3">
              <span aria-hidden className="absolute inset-y-4 start-[21px] w-0.5 bg-tunnel/25 lg:inset-x-6 lg:top-[21px] lg:bottom-auto lg:h-0.5 lg:w-auto" />
              {JOURNEY.map(([key, step], i) => {
                const a = byKey.get(key)!;
                return (
                  <li key={key} className="relative flex gap-4 lg:flex-col lg:gap-3">
                    <span className="relative z-[1] grid size-11 shrink-0 place-items-center rounded-full bg-tunnel text-lg font-extrabold text-paper ring-4 ring-paper">{i + 1}</span>
                    <div className="min-w-0 flex-1 rounded-[var(--radius-panel)] border border-line bg-sheet p-4">
                      <p className="font-bold leading-snug">{t(step)}</p>
                      <p className="mt-1 text-sm text-ink-soft">{a.name[locale]}</p>
                      <div className="mt-3"><SwitchButton account={a.key} current={me?.key === a.key} label={`${t("enterAs")}: ${a.name[locale]}`} /></div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>

          <section aria-labelledby="try" className="mt-14 rounded-[var(--radius-panel)] bg-tunnel-tint p-5 sm:p-7">
            <h2 id="try" className="text-xl font-extrabold">{t("tryTitle")}</h2>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {(["try1", "try2", "try3", "try4", "try5"] as const).map((k) => (
                <li key={k} className="flex gap-2.5 text-[0.98rem]"><span aria-hidden className="mt-2.5 size-1.5 shrink-0 rounded-full bg-tunnel" />{t(k)}</li>
              ))}
            </ul>
          </section>

          {/* every account */}
          <section aria-labelledby="accounts" className="mt-14">
            <h2 id="accounts" className="text-2xl font-extrabold sm:text-3xl">{t("accountsTitle")}</h2>
            <div className="mt-6 grid gap-10 lg:grid-cols-2 lg:gap-x-12">
              {DEMO_GROUPS.map((g) => (
                <div key={g.key}>
                  <h3 className="border-b border-line pb-2 text-lg font-bold">{g.name[locale]}</h3>
                  <ul className="divide-y divide-line">
                    {DEMO_ACCOUNTS.filter((a) => a.group === g.key).map((a) => (
                      <li key={a.key} className="flex items-center gap-3 py-3">
                        <Avatar a={a} locale={locale} />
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
          </section>

          {/* readiness straight from the tracker */}
          <section aria-labelledby="ready" className="mt-16">
            <h2 id="ready" className="text-2xl font-extrabold sm:text-3xl">{t("readinessTitle")}</h2>
            <p className="mt-2 text-ink-soft">{t("readinessIntro", { total })}</p>
            <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm">
              {KINDS.map((k) => (
                <li key={k} className="flex items-center gap-2"><span aria-hidden className={`size-3 rounded-sm ${BAR[k]}`} />{t(`lg_${k}`)}</li>
              ))}
            </ul>
            <div className="mt-6 grid gap-4">
              {parts.map((p) => {
                const s = sum(p.list);
                return (
                  <details key={p.key} className="group rounded-[var(--radius-panel)] border border-line bg-sheet">
                    <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-2 p-4 sm:p-5">
                      <span className="text-lg font-bold">{t(p.key)}</span>
                      <span className="text-sm text-ink-soft">{t("sectionLine", { done: s.counts.done, total: s.total })}</span>
                      <span aria-hidden className="ms-auto text-xl text-tunnel transition-transform group-open:rotate-45">+</span>
                      <span className="basis-full"><Bar s={s} label={t("sectionLine", { done: s.counts.done, total: s.total })} /></span>
                    </summary>
                    <ul className="divide-y divide-line border-t border-line px-4 sm:px-5">
                      {p.list.map((sec) => (
                        <li key={sec.id} className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,14rem)_9rem] sm:items-center sm:gap-4">
                          <span className="min-w-0"><span className="me-2 font-bold text-tunnel tabular-nums" dir="ltr">{sec.id}</span>{sec.title}</span>
                          <Bar s={sec} label={t("sectionLine", { done: sec.counts.done, total: sec.total })} />
                          <span className="text-sm whitespace-nowrap text-ink-soft tabular-nums sm:text-end">{t("sectionLine", { done: sec.counts.done, total: sec.total })}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                );
              })}
            </div>
          </section>

          <section aria-labelledby="reset" className="mt-16 max-w-2xl rounded-[var(--radius-panel)] border border-bad/30 p-5 sm:p-7">
            <h2 id="reset" className="text-xl font-extrabold">{t("resetTitle")}</h2>
            <p className="mt-2 text-ink-soft">{t("resetBody")}</p>
            {seededAt && (
              <p className="mt-2 text-sm text-ink-soft">
                {t("lastReset", { when: new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jerusalem" }).format(new Date(seededAt)) })}
              </p>
            )}
            <ResetForm />
          </section>
        </div>
      </main>
    </>
  );
}
