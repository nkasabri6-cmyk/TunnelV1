import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { buttonClass } from "@/components/ui/button";
import { FollowButton, LikeButton, NetForm } from "@/components/network/buttons";
import { ShareButton } from "@/components/store/share-button";
import { ReportButton } from "@/components/trust/report-button";
import { addComment, hideComment, saveWork } from "@/lib/actions/network";
import { getCategoryTree } from "@/lib/data/catalog";
import { hasCreativeNetwork, hasTrust } from "@/lib/data/features";
import { localName } from "@/lib/domain/localized";
import { videoEmbed } from "@/lib/domain/video";
import { mediaUrl } from "@/lib/media";
import { getUser } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Item = { id: string; org_id: string; title: string; description: string | null; category_id: string | null; client_name: string | null; year: number | null; images: string[]; video_url: string | null; tags: string[] };

async function load(id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("portfolio_items").select("id, org_id, title, description, category_id, client_name, year, images, video_url, tags").eq("id", id).eq("published", true).maybeSingle();
  return data as Item | null;
}
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const w = await load((await params).id);
  return w ? { title: w.title, description: w.description?.slice(0, 160) ?? undefined, openGraph: w.images[0] ? { images: [mediaUrl(w.images[0])!] } : undefined } : {};
}

/** One piece of work: images and video, the business, appreciations, collections, comments, credits — and ordering a similar service. */
export default async function WorkPage({ params }: { params: Promise<{ locale: Locale; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  if (!(await hasCreativeNetwork())) notFound();
  const w = await load(id);
  if (!w) notFound();
  const [t, format, user, tree] = await Promise.all([getTranslations("network"), getFormatter(), getUser(), getCategoryTree()]);
  const supabase = await createClient();
  const [{ data: counts }, { data: metaRow }, { data: cols }, { data: offers }, { data: others }] = await Promise.all([
    supabase.rpc("org_social_counts", { p_org: w.org_id }),
    supabase.rpc("work_item_meta", { p_item: id }),
    user ? supabase.from("work_collections").select("id, name").order("name") : Promise.resolve({ data: [] }),
    w.category_id ? supabase.rpc("public_listings", { p_category: w.category_id, p_vendor: w.org_id, p_limit: 1 }) : Promise.resolve({ data: [] }),
    supabase.from("portfolio_items").select("id, title, images").eq("org_id", w.org_id).eq("published", true).neq("id", id).order("created_at", { ascending: false }).limit(4),
  ]);
  const meta = metaRow as { org: { id: string; slug: string; name: string }; likes: number; liked: boolean; owner: boolean;
    comments: { id: string; body: string; at: string; hidden: boolean; author: string }[]; credits: { name: string; slug: string; role: string }[] };
  if (!meta?.org) notFound();
  const org = meta.org;
  const c = (counts ?? { followers: 0, works: 0, following: false }) as { followers: number; works: number; following: boolean };
  const owner = meta.owner;
  const trust = !!user && (await hasTrust());
  const category = tree.flatMap((x) => [x, ...x.children]).find((x) => x.id === w.category_id);
  const login = `/login?next=${encodeURIComponent(`/work/${id}`)}`;
  const hasOffer = ((offers ?? []) as unknown[]).length > 0;
  const orderHref = hasOffer ? `/v/${org.slug}` : `/request?${new URLSearchParams({ vendor: org.id, ...(w.category_id ? { category: w.category_id } : {}) })}`;
  const embed = w.video_url ? videoEmbed(w.video_url) : null;
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-[1100px] px-5 pb-24 pt-8 sm:px-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-[clamp(1.8rem,5vw,2.8rem)] font-extrabold leading-tight">{w.title}</h1>
            <p className="mt-1 text-ink-soft">{t("by")} <Link href={`/v/${org.slug}`} className="font-semibold text-ink hover:underline">{org.name}</Link>
              {category ? ` · ${localName(category, locale)}` : ""}{w.client_name ? ` · ${t("client")}: ${w.client_name}` : ""}{w.year ? ` · ${w.year}` : ""}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <LikeButton item={w.id} liked={meta.liked} count={meta.likes} signedIn={!!user} loginHref={login} />
            {!owner && <FollowButton org={org.id} following={!!c.following} signedIn={!!user} loginHref={login} />}
            <ShareButton title={w.title} />
          </div>
        </header>

        <div className="mt-6 grid gap-4" data-testid="work-media">
          {embed && <div className="aspect-video overflow-hidden rounded-[18px] bg-ink"><iframe src={embed} title={w.title} className="size-full" allow="encrypted-media; picture-in-picture" allowFullScreen loading="lazy" /></div>}
          {w.images.map((img, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={img} src={mediaUrl(img)!} alt={`${w.title} — ${i + 1}`} loading={i ? "lazy" : "eager"} className="w-full rounded-[18px] bg-mist object-contain" />
          ))}
        </div>

        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] [&>*]:min-w-0">
          <div>
            {w.description && <p className="max-w-[68ch] whitespace-pre-line text-lg leading-relaxed">{w.description}</p>}
            {w.tags.length > 0 && <ul className="mt-4 flex flex-wrap gap-2">{w.tags.map((g) => <li key={g}><Link href={`/work?q=${encodeURIComponent(g)}`} className="rounded-full bg-mist px-3 py-1 text-sm">#{g}</Link></li>)}</ul>}
            <section className="mt-10" aria-labelledby="cm" data-testid="comments">
              <h2 id="cm" className="text-xl font-extrabold">{t("comments")}</h2>
              {meta.comments.length === 0 && <p className="mt-2 text-ink-soft">{t("noComments")}</p>}
              <ul className="mt-3 grid gap-3">
                {meta.comments.map((m) => (
                  <li key={m.id} className={`rounded-[14px] p-3 ${m.hidden ? "bg-mist opacity-60" : "bg-cream"}`}>
                    <p className="text-sm"><b>{m.author}</b> · <span className="text-ink-soft">{format.dateTime(new Date(m.at), { dateStyle: "medium" })}</span></p>
                    <p className="mt-1 whitespace-pre-line" dir="auto">{m.body}</p>
                    {trust && !owner && !m.hidden && <ReportButton kind="comment" target={m.id} />}
                    {owner && <NetForm action={hideComment} submit={m.hidden ? "↺" : t("hide")} variant="ghost" className="mt-1 flex"><input type="hidden" name="id" value={m.id} /><input type="hidden" name="hidden" value={String(!m.hidden)} /></NetForm>}
                  </li>
                ))}
              </ul>
              {user ? (
                <NetForm action={addComment} submit={t("send")} variant="primary" className="mt-4 grid gap-2" testId="comment-form">
                  <input type="hidden" name="item" value={w.id} />
                  <textarea name="body" required minLength={2} maxLength={1000} rows={2} aria-label={t("comment")} placeholder={t("comment")} className="rounded-[var(--radius-field)] border border-line bg-sheet p-3" />
                </NetForm>
              ) : <Link href={login} className="mt-4 inline-block font-semibold text-tunnel underline">{t("signInTo")}</Link>}
            </section>
          </div>
          <aside className="grid content-start gap-4">
            <div className="rounded-[20px] p-5 ring-1 ring-line">
              <Link href={`/v/${org.slug}`} className="text-lg font-bold hover:underline">{org.name}</Link>
              <p className="mt-1 text-sm text-ink-soft">{t("followers", { n: c.followers })} · {t("works", { n: c.works })}</p>
              <Link href={orderHref} className={`${buttonClass("primary")} mt-4 w-full`} data-testid="order-similar">{t("orderSimilar")}</Link>
              <Link href={`/v/${org.slug}`} className="mt-2 block text-center text-sm font-semibold text-tunnel underline">{t("toStore", { name: org.name })}</Link>
            </div>
            {trust && !owner && <div data-testid="report-work"><ReportButton kind="work" target={w.id} /></div>}
            {meta.credits.length > 0 && (
              <div className="rounded-[20px] p-5 ring-1 ring-line" data-testid="credits"><h2 className="font-bold">{t("credits")}</h2>
                <ul className="mt-2 grid gap-1 text-sm">{meta.credits.map((x) => <li key={x.slug}><Link href={`/v/${x.slug}`} className="font-semibold hover:underline">{x.name}</Link> · {x.role}</li>)}</ul></div>
            )}
            {user && (
              <div className="rounded-[20px] p-5 ring-1 ring-line"><h2 className="font-bold">{t("save")}</h2>
                <NetForm action={saveWork} submit={t("save")} className="mt-2 grid gap-2" testId="save-form">
                  <input type="hidden" name="item" value={w.id} />
                  {((cols ?? []) as { id: string; name: string }[]).length > 0 && (
                    <select name="collection" aria-label={t("collection")} className="h-10 rounded-[var(--radius-field)] border border-line bg-sheet px-3">
                      <option value="">{t("newCollection")}</option>{((cols ?? []) as { id: string; name: string }[]).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
                  )}
                  <input name="name" maxLength={60} placeholder={t("newCollection")} aria-label={t("newCollection")} className="h-10 rounded-[var(--radius-field)] border border-line bg-sheet px-3" />
                </NetForm>
              </div>
            )}
          </aside>
        </div>

        {((others ?? []) as { id: string; title: string; images: string[] }[]).length > 0 && (
          <section className="mt-14"><h2 className="text-xl font-extrabold">{t("moreFrom", { name: org.name })}</h2>
            <ul className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">{((others ?? []) as { id: string; title: string; images: string[] }[]).map((o) => (
              <li key={o.id}><Link href={`/work/${o.id}`} className="block">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={mediaUrl(o.images[0])!} alt="" loading="lazy" className="aspect-[4/3] w-full rounded-[14px] bg-mist object-cover" /><span className="mt-1.5 block truncate text-sm font-semibold">{o.title}</span></Link></li>))}</ul>
          </section>
        )}
      </main>
    </>
  );
}
