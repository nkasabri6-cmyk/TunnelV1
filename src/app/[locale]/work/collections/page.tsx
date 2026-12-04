import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { NetForm } from "@/components/network/buttons";
import { removeSave } from "@/lib/actions/network";
import { hasCreativeNetwork } from "@/lib/data/features";
import { mediaUrl } from "@/lib/media";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

/** My saved work, by collection. */
export default async function Collections({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireProfile(locale, "/work/collections");
  if (!(await hasCreativeNetwork())) notFound();
  const t = await getTranslations("network");
  const supabase = await createClient();
  const { data } = await supabase.from("work_collections").select("id, name, work_saves(item_id, portfolio_items(id, title, images))").order("created_at", { ascending: false });
  const cols = (data ?? []) as unknown as { id: string; name: string; work_saves: { item_id: string; portfolio_items: { id: string; title: string; images: string[] } | null }[] }[];
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-[1100px] px-5 pb-24 pt-8 sm:px-8">
        <Link href="/work" className="text-sm font-semibold text-tunnel underline">{t("title")}</Link>
        <h1 className="mt-2 text-3xl font-extrabold">{t("collections")}</h1>
        {cols.length === 0 ? <p className="mt-6 text-ink-soft">{t("noCollections")}</p> : cols.map((c) => (
          <section key={c.id} className="mt-8" data-collection={c.name}>
            <h2 className="text-xl font-bold">{c.name} <span className="text-base font-normal text-ink-soft">({t("works", { n: c.work_saves.length })})</span></h2>
            <ul className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 [&>*]:min-w-0">
              {c.work_saves.filter((s) => s.portfolio_items).map((s) => (
                <li key={s.item_id}>
                  <Link href={`/work/${s.item_id}`} className="block">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={mediaUrl(s.portfolio_items!.images[0])!} alt="" className="aspect-[4/3] w-full rounded-[14px] bg-mist object-cover" />
                    <span className="mt-1.5 block truncate text-sm font-semibold">{s.portfolio_items!.title}</span>
                  </Link>
                  <NetForm action={removeSave} submit="×" variant="ghost" className="flex"><input type="hidden" name="collection" value={c.id} /><input type="hidden" name="item" value={s.item_id} /></NetForm>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>
    </>
  );
}
