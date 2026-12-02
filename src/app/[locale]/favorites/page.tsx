import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { VendorCard, type VendorCardData } from "@/components/feed/feed";
import { buttonClass } from "@/components/ui/button";
import { categoryArt } from "@/lib/media";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { robots: { index: false } };

export default async function Favorites({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const profile = await requireProfile(locale, "/favorites");
  const t = await getTranslations("app");
  const supabase = await createClient();
  const { data: favs } = await supabase.from("favorites").select("org_id").eq("user_id", profile.id).order("created_at", { ascending: false });
  const ids = (favs ?? []).map((f) => f.org_id as string);
  const { data } = ids.length ? await supabase.rpc("vendor_cards", { p_ids: ids }) : { data: [] };
  const cards = (data ?? []) as VendorCardData[];
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-[1240px] px-5 pt-6 pb-24 sm:px-8 sm:pt-10">
        <h1 className="text-[clamp(1.8rem,5vw,2.4rem)] font-extrabold leading-tight tracking-[-0.01em]">{t("favoritesTitle")}</h1>
        {cards.length === 0 ? (
          <div className="mt-8 grid max-w-xl justify-items-center gap-4 rounded-[24px] bg-cream p-8 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={categoryArt("influencers")} alt="" className="w-44" />
            <p className="text-lg">{t("noFavorites")}</p>
            <Link href="/" className={buttonClass("primary")}>{t("startShopping")}</Link>
          </div>
        ) : (
          <ul className="mt-6 grid gap-x-5 gap-y-8 [&>li]:w-full sm:grid-cols-2 lg:grid-cols-3">
            {cards.map((v) => <VendorCard key={v.id} v={v} fav back="/favorites" />)}
          </ul>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
