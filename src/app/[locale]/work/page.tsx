import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { LikeButton } from "@/components/network/buttons";
import { getCategoryTree } from "@/lib/data/catalog";
import { hasCreativeNetwork } from "@/lib/data/features";
import { localName } from "@/lib/domain/localized";
import { mediaUrl } from "@/lib/media";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type W = { id: string; title: string; images: string[]; org_slug: string; org_name: string; likes: number; comments: number; liked: boolean };

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "network" });
  return { title: t("title"), description: t("sub") };
}

/** Explore published work (Behance-style), filter by field, newest or most appreciated, or only businesses I follow. */
export default async function Work({ params, searchParams }: { params: Promise<{ locale: Locale }>; searchParams: Promise<{ c?: string; sort?: string; f?: string; q?: string; n?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!(await hasCreativeNetwork())) notFound();
  const sp = await searchParams;
  const [t, tree, user] = await Promise.all([getTranslations("network"), getCategoryTree(), getUser()]);
  const cat = tree.find((c) => c.id === sp.c)?.id ?? null;
  const sort = sp.sort === "popular" ? "popular" : "recent";
  const following = sp.f === "1" && !!user;
  const q = (sp.q ?? "").trim().slice(0, 60) || null;
  const n = Math.min(Math.max(Number(sp.n) || 24, 24), 96);
  const supabase = await createClient();
  const { data } = await supabase.rpc("work_feed", { p_category: cat, p_sort: sort, p_following: following, p_q: q, p_limit: n + 1, p_offset: 0 });
  const rows = (data ?? []) as W[];
  const more = rows.length > n;
  const link = (o: Record<string, string | null>) => { const s = new URLSearchParams(Object.entries({ c: cat, sort, f: following ? "1" : null, q, ...o }).filter(([, v]) => v) as [string, string][]); return `/work${s.size ? `?${s}` : ""}`; };
  const chip = (active: boolean) => `shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${active ? "bg-ink text-paper" : "ring-1 ring-line hover:ring-ink"}`;
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-[1300px] px-5 pb-24 pt-8 sm:px-8">
        <h1 className="tn-marquee text-[clamp(2rem,6vw,3.4rem)] font-extrabold leading-tight">{t("title")}</h1>
        <p className="mt-2 max-w-[62ch] text-ink-soft">{t("sub")}</p>
        <form className="mt-6 flex max-w-xl gap-2" role="search">
          {cat && <input type="hidden" name="c" value={cat} />}<input type="hidden" name="sort" value={sort} />
          <input name="q" defaultValue={q ?? ""} placeholder={t("search")} aria-label={t("search")} className="h-11 min-w-0 flex-1 rounded-full border border-line bg-sheet px-4" />
        </form>
        <nav className="mt-5 flex gap-2 overflow-x-auto pb-1" aria-label={t("title")}>
          <Link href={link({ c: null })} className={chip(!cat)}>{t("all")}</Link>
          {tree.map((c) => <Link key={c.id} href={link({ c: c.id })} className={chip(cat === c.id)}>{localName(c, locale)}</Link>)}
        </nav>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          <Link href={link({ sort: "recent" })} className={chip(sort === "recent")}>{t("recent")}</Link>
          <Link href={link({ sort: "popular" })} className={chip(sort === "popular")}>{t("popular")}</Link>
          {user && <Link href={link({ f: following ? null : "1" })} className={chip(following)}>{t("following")}</Link>}
          {user && <Link href="/work/collections" className="ms-auto self-center font-semibold text-tunnel underline">{t("collections")}</Link>}
        </div>
        {rows.length === 0 ? <p className="mt-10 text-ink-soft">{following ? t("emptyFollowing") : t("empty")}</p> : (
          <ul className="mt-6 grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 [&>*]:min-w-0" data-testid="work-feed">
            {rows.slice(0, n).map((w) => (
              <li key={w.id} className="group" data-work={w.title}>
                <Link href={`/work/${w.id}`} aria-hidden tabIndex={-1} className="block overflow-hidden rounded-[18px] bg-mist">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={mediaUrl(w.images[0])!} alt="" loading="lazy" className="aspect-[4/3] w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
                </Link>
                <div className="mt-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0"><Link href={`/work/${w.id}`} className="block truncate font-bold hover:text-tunnel">{w.title}</Link>
                    <Link href={`/v/${w.org_slug}`} className="text-sm text-ink-soft hover:underline">{w.org_name}</Link></div>
                  <LikeButton item={w.id} liked={w.liked} count={w.likes} signedIn={!!user} loginHref={`/login?next=${encodeURIComponent("/work")}`} compact />
                </div>
              </li>
            ))}
          </ul>
        )}
        {more && <div className="mt-10 text-center"><Link href={link({ n: String(n + 24) })} scroll={false} className="inline-flex h-11 items-center rounded-full px-6 font-semibold ring-1 ring-line hover:ring-ink">{t("more")}</Link></div>}
      </main>
    </>
  );
}
