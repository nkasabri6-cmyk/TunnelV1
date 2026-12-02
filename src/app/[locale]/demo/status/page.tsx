import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { IconArrowBack } from "@/components/ui/icons";
import { IS_DEMO } from "@/lib/demo/config";
import { SYSTEMS } from "@/lib/demo/systems";
import readiness from "@/lib/demo/readiness.json";

export const metadata: Metadata = { title: "Demo status", robots: { index: false, follow: false } };

const KINDS = ["done", "built", "partial", "db", "external", "missing"] as const;
type Kind = (typeof KINDS)[number];
const BAR: Record<Kind, string> = { done: "bg-tunnel", built: "bg-tunnel/60", partial: "bg-tunnel/25", db: "bg-ink/20", external: "bg-warn/55", missing: "bg-line" };
type Sum = { counts: Record<Kind, number>; total: number };
type Section = Sum & { id: string; title: string };

function Bar({ s, label }: { s: Sum; label: string }) {
  return (
    <div className="flex h-2 w-full overflow-hidden rounded-full bg-line/50" role="img" aria-label={label}>
      {KINDS.map((k) => s.counts[k] > 0 && <span key={k} className={BAR[k]} style={{ width: `${(100 * s.counts[k]) / s.total}%` }} />)}
    </div>
  );
}

export default async function DemoStatus({ params }: { params: Promise<{ locale: Locale }> }) {
  if (!IS_DEMO) notFound();
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("demo");
  const sections = readiness as Section[];
  const sec = new Map(sections.map((x) => [x.id, x]));
  const total = sections.reduce((n, x) => n + x.total, 0);
  const sumOf = (ids: string[]): Sum => {
    const list = ids.map((id) => sec.get(id)).filter(Boolean) as Section[];
    return { counts: Object.fromEntries(KINDS.map((k) => [k, list.reduce((n, x) => n + x.counts[k], 0)])) as Record<Kind, number>, total: list.reduce((n, x) => n + x.total, 0) };
  };
  return (
    <main id="main" className="mx-auto min-h-dvh max-w-[1000px] px-5 pt-6 pb-24 sm:px-8">
      <Link href="/demo" className="inline-flex items-center gap-2 font-semibold text-tunnel"><IconArrowBack className="size-4" />{t("backToCenter")}</Link>
      <h1 className="mt-6 text-[clamp(1.8rem,5vw,2.6rem)] font-black">{t("statusTitle")}</h1>
      <p className="mt-2 text-ink-soft">{t("statusIntro")}</p>
      <ul className="mt-8 grid gap-3">
        {SYSTEMS.map((s) => {
          const st = sumOf(s.sections);
          const line = t("statusLine", { done: st.counts.done, total: st.total });
          return (
            <li key={s.key} className="grid gap-2 rounded-[20px] p-4 ring-1 ring-line">
              <p className="flex flex-wrap items-baseline justify-between gap-2"><span className="font-bold">{s.name[locale]}</span><span className="text-sm text-ink-soft">{line}</span></p>
              <Bar s={st} label={line} />
              {s.notYet.length > 0 && <p className="text-sm text-ink-soft"><span className="font-semibold">{t("notYet")}:</span> {s.notYet.map((n) => n[locale]).join(" · ")}</p>}
            </li>
          );
        })}
      </ul>
      <h2 id="ready" className="mt-12 text-xl font-extrabold">{t("readinessTitle")}</h2>
      <p className="text-sm text-ink-soft">{t("readinessIntro", { total })}</p>
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {sections.map((x) => (
          <li key={x.id} className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,14rem)_9rem] sm:items-center sm:gap-4">
            <span className="min-w-0"><span className="me-2 font-bold text-tunnel tabular-nums" dir="ltr">{x.id}</span>{x.title}</span>
            <Bar s={x} label={t("sectionLine", { done: x.counts.done, total: x.total })} />
            <span className="text-sm whitespace-nowrap text-ink-soft tabular-nums sm:text-end">{t("sectionLine", { done: x.counts.done, total: x.total })}</span>
          </li>
        ))}
      </ul>
    </main>
  );
}
