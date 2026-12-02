import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { IconChevron } from "@/components/ui/icons";
import { buttonClass } from "@/components/ui/button";
import { buyerWorkspaces } from "@/lib/data/customer";
import { getCategoryTree } from "@/lib/data/catalog";
import { localName } from "@/lib/domain/localized";
import { categoryArt } from "@/lib/media";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { robots: { index: false } };
type Req = { id: string; title: string; status: string; category_id: string; needed_by: string | null; created_at: string; quotes: { count: number }[] };

/** Customer app: my quote requests and how many offers each one got. */
export default async function MyQuotes({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireProfile(locale, "/quotes");
  const [t, format, tree, ws] = await Promise.all([getTranslations("quotes"), getFormatter(), getCategoryTree(), buyerWorkspaces()]);
  const supabase = await createClient();
  const { data } = ws.length
    ? await supabase.from("quote_requests").select("id,title,status,category_id,needed_by,created_at,quotes(count)").in("buyer_org_id", ws.map((w) => w.id)).order("created_at", { ascending: false }).returns<Req[]>()
    : { data: [] as Req[] };
  const flat = tree.flatMap((c) => [{ c, top: c }, ...c.children.map((s) => ({ c: s, top: c }))]);
  const cat = new Map(flat.map((x) => [x.c.id, x]));
  const list = data ?? [];
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-3xl px-5 pt-6 pb-24 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-[clamp(1.8rem,5vw,2.4rem)] font-extrabold leading-tight tracking-[-0.01em]">{t("title")}</h1>
            <p className="mt-1 text-ink-soft">{t("intro")}</p>
          </div>
          <Link href="/request" className={buttonClass("primary")}>{t("new")}</Link>
        </div>
        {list.length === 0 ? (
          <div className="mt-8 rounded-[24px] bg-cream p-6"><p className="font-semibold">{t("empty")}</p></div>
        ) : (
          <ul className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-3">
            {list.map((r) => {
              const n = r.quotes?.[0]?.count ?? 0;
              const c = cat.get(r.category_id);
              return (
                <li key={r.id} className="min-w-0">
                  <Link href={`/quotes/${r.id}`} className="flex items-center gap-4 rounded-[20px] bg-paper p-4 shadow-[var(--shadow-card)] ring-1 ring-line hover:ring-tunnel">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={categoryArt(c?.top.slug)} alt="" className="size-16 shrink-0 rounded-[14px] bg-cream object-contain p-1" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{r.title}</span>
                      <span className="block truncate text-sm text-ink-soft">{c ? localName(c.c, locale) : ""} · {format.dateTime(new Date(r.created_at), { dateStyle: "medium" })}</span>
                      <span className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${r.status === "open" ? (n ? "bg-tunnel-tint text-tunnel" : "bg-cream text-ink") : "bg-canvas text-ink-soft"}`}>
                        {r.status === "open" ? t("offers", { count: n }) : t(`st_${r.status}`)}
                      </span>
                    </span>
                    <IconChevron className="size-5 shrink-0" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </>
  );
}
