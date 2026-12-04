import { getFormatter, getTranslations } from "next-intl/server";
import type { UsageRow } from "@/lib/client-center";
import { shekelFmt } from "@/lib/domain/documents";

export type Report = {
  month: string; client: string; company: string | null; business: { name: string; logo: string | null };
  plans: { id: string; title: string; items: UsageRow[] }[];
  work: { date: string; item: string; qty: number; status: string; note: string | null }[];
  projects: { title: string; status: string; due: string | null; tasks_done: number; tasks_open: number }[];
  social: { published: number; posts: { title: string; at: string; networks: string[] }[]; reach: number; source: string };
  money: { invoiced: number; paid: number; open: number; media: number };
};

/** The monthly client report — same layout in the workspace, in print and in the client portal. */
export async function ClientReport({ r, locale }: { r: Report; locale: string }) {
  const t = await getTranslations("cc");
  const tb = await getTranslations("biz");
  const format = await getFormatter();
  const money = (a: number) => shekelFmt(Number(a), locale);
  const label = format.dateTime(new Date(`${r.month}T00:00:00Z`), { month: "long", year: "numeric", timeZone: "UTC" });
  const totals = r.plans.flatMap((p) => p.items).reduce((a, i) => ({ inc: a.inc + Number(i.included), used: a.used + Number(i.done) + Number(i.approved) + Number(i.pending) }), { inc: 0, used: 0 });
  return (
    <article className="rounded-[var(--radius-panel)] bg-paper p-6 ring-1 ring-line sm:p-10 print:ring-0" data-testid="client-report">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-6">
        <div>
          <p className="text-sm font-semibold text-ink-soft">{r.business.name}</p>
          <h2 className="mt-1 text-3xl font-extrabold text-tunnel">{t("reportFor", { client: r.company ?? r.client })}</h2>
          <p className="mt-1 text-lg">{label}</p>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {r.business.logo && <img src={r.business.logo} alt="" className="h-14 w-auto object-contain" />}
      </header>

      <section className="mt-6 grid gap-4 sm:grid-cols-3 [&>*]:min-w-0">
        <div className="rounded-[16px] bg-sky/40 p-4"><p className="text-sm text-ink-soft">{t("rWorkDone")}</p><p className="mt-1 text-2xl font-extrabold tabular-nums" data-used={totals.used}>{totals.inc ? t("ofIncluded", { used: totals.used, inc: totals.inc }) : totals.used}</p></div>
        <div className="rounded-[16px] bg-sky/40 p-4"><p className="text-sm text-ink-soft">{t("rPublished")}</p><p className="mt-1 text-2xl font-extrabold tabular-nums" data-published={r.social.published}>{r.social.published}</p>
          {r.social.reach > 0 && <p className="text-sm text-ink-soft">{t("rReach", { n: format.number(r.social.reach) })}</p>}</div>
        <div className="rounded-[16px] bg-sky/40 p-4"><p className="text-sm text-ink-soft">{t("rInvoiced")}</p><p className="mt-1 text-2xl font-extrabold tabular-nums">{money(r.money.invoiced)}</p>
          <p className="text-sm text-ink-soft">{t("rPaidOpen", { paid: money(r.money.paid), open: money(r.money.open) })}</p></div>
      </section>

      {r.plans.map((p) => (
        <section key={p.id} className="mt-8">
          <h3 className="text-lg font-extrabold">{p.title}</h3>
          <ul className="mt-3 grid gap-3">
            {p.items.map((i) => {
              const used = Number(i.done) + Number(i.approved) + Number(i.pending);
              return (
                <li key={i.item_key}>
                  <div className="flex justify-between gap-3 text-sm"><span className="font-semibold">{i.label}</span><span className="tabular-nums">{t("ofIncluded", { used, inc: Number(i.included) })}{Number(i.overage) ? ` · ${t("over", { n: Number(i.overage) })}` : ""}</span></div>
                  <div className="mt-1 h-2 rounded-full bg-line"><div className={`h-full rounded-full ${Number(i.overage) ? "bg-bad" : "bg-tunnel"}`} style={{ width: `${Math.min(100, (used / Math.max(1, Number(i.included))) * 100)}%` }} /></div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {r.projects.length > 0 && (
        <section className="mt-8">
          <h3 className="text-lg font-extrabold">{t("rProjects")}</h3>
          <ul className="mt-3 divide-y divide-line border-y border-line text-sm">
            {r.projects.map((p, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-2 py-2.5"><span className="font-semibold">{p.title}</span>
                <span className="text-ink-soft">{tb(`pstatus_${p.status}`)} · {t("tasksDoneOpen", { done: Number(p.tasks_done), open: Number(p.tasks_open) })}</span></li>
            ))}
          </ul>
        </section>
      )}

      {r.social.posts.length > 0 && (
        <section className="mt-8">
          <h3 className="text-lg font-extrabold">{t("rPosts")}</h3>
          <ul className="mt-3 grid gap-1.5 text-sm">
            {r.social.posts.map((p, i) => <li key={i}>{format.dateTime(new Date(p.at), { day: "numeric", month: "short" })} · {p.title}</li>)}
          </ul>
          <p className="mt-2 text-xs text-ink-soft">{t("rManualNumbers")}</p>
        </section>
      )}

      {Number(r.money.media) > 0 && <p className="mt-8 text-sm">{t("rMedia", { amount: money(r.money.media) })}</p>}
      <footer className="mt-10 border-t border-line pt-4 text-xs text-ink-soft">{t("rFooter", { business: r.business.name })}</footer>
    </article>
  );
}
