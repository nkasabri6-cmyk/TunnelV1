import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { NetForm } from "@/components/network/buttons";
import { answerCredit } from "@/lib/actions/network";
import { hasCreativeNetwork } from "@/lib/data/features";
import { buttonClass } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { deletePortfolioItem, setPublished } from "@/lib/actions/portfolio";
import { portfolioUrl, type PortfolioItem } from "@/lib/data/portfolio";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export default async function PortfolioPage({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ saved?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("portfolio");
  const supabase = await createClient();
  const { data } = await supabase.from("portfolio_items").select("*").eq("org_id", ws.id).order("sort").order("created_at", { ascending: false });
  const items = (data ?? []) as PortfolioItem[];
  const edit = can("catalog.manage");
  const saved = (await searchParams).saved === "1";
  const pendingCredits = await (async () => {
    if (!(await hasCreativeNetwork())) return [] as { item_id: string; role: string; portfolio_items: { title: string } | null }[];
    const { data } = await (await createClient()).from("work_credits").select("item_id, role, portfolio_items(title)").eq("org_id", ws.id).eq("status", "pending");
    return (data ?? []) as unknown as { item_id: string; role: string; portfolio_items: { title: string } | null }[];
  })();
  const tn = await getTranslations("network");
  return (
    <div className="mx-auto max-w-6xl">
      {pendingCredits.length > 0 && (
        <section className="mb-6 rounded-[var(--radius-panel)] bg-sky/40 p-5" data-testid="pending-credits">
          <h2 className="font-bold">{tn("pendingCredits")}</h2>
          <ul className="mt-2 grid gap-2">{pendingCredits.map((c) => (
            <li key={c.item_id} className="flex flex-wrap items-center gap-2 text-sm"><b>{c.portfolio_items?.title}</b> · {c.role}
              <NetForm action={answerCredit} submit={tn("accept")} variant="primary" className="flex"><input type="hidden" name="item" value={c.item_id} /><input type="hidden" name="org" value={ws.id} /><input type="hidden" name="accept" value="true" /></NetForm>
              <NetForm action={answerCredit} submit={tn("decline")} variant="ghost" className="flex"><input type="hidden" name="item" value={c.item_id} /><input type="hidden" name="org" value={ws.id} /><input type="hidden" name="accept" value="false" /></NetForm>
            </li>))}</ul>
        </section>
      )}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-5xl text-tunnel">{t("title")}</h1>
          <p className="mt-2 max-w-[62ch] text-ink-soft">{t("intro")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {ws.vendor_status === "approved" && <Link href={`/v/${ws.slug}`} className={buttonClass("ghost")}>{t("viewOnPage")}</Link>}
          {edit && <Link href={`/app/${ws.slug}/portfolio/new`} className={buttonClass("primary")}>{t("new")}</Link>}
        </div>
      </div>
      {saved && <div className="mt-6"><Notice tone="ok">{t("saved")}</Notice></div>}
      {!edit && <div className="mt-6"><Notice>{t("readOnly")}</Notice></div>}
      {items.length === 0 ? <p className="mt-10 max-w-[60ch] text-lg text-ink-soft">{t("empty")}</p> : (
        <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((it) => (
            <li key={it.id} className="overflow-hidden rounded-[var(--radius-panel)] bg-sheet ring-1 ring-line">
              {it.images[0]
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={portfolioUrl(it.images[0])} alt="" className="aspect-[4/3] w-full object-cover" />
                : <div className="aspect-[4/3] w-full bg-tunnel-tint" />}
              <div className="grid gap-2 p-4">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-bold leading-snug">{it.title}</h2>
                  <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${it.published ? "bg-ok/10 text-ok" : "bg-ink/8 text-ink-soft"}`}>{it.published ? t("published") : t("draft")}</span>
                </div>
                <p className="text-sm text-ink-soft">{[it.client_name, it.year, t("imagesCount", { n: it.images.length })].filter(Boolean).join(" · ")}</p>
                {edit && (
                  <div className="mt-1 flex flex-wrap gap-2">
                    <Link href={`/app/${ws.slug}/portfolio/${it.id}`} className={buttonClass("quiet", "sm")}>{t("edit")}</Link>
                    {(it.published || it.images.length > 0) && (
                      <form action={setPublished}><input type="hidden" name="id" value={it.id} /><input type="hidden" name="slug" value={ws.slug} />
                        <input type="hidden" name="published" value={it.published ? "false" : "true"} />
                        <button className={buttonClass("ghost", "sm")}>{it.published ? t("unpublish") : t("doPublish")}</button></form>
                    )}
                    <form action={deletePortfolioItem}><input type="hidden" name="id" value={it.id} /><input type="hidden" name="slug" value={ws.slug} />
                      <button className={buttonClass("danger", "sm")}>{t("delete")}</button></form>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
