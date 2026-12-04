import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { hasCampaigns } from "@/lib/data/features";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { LocaleSwitcher } from "@/components/site/locale-switcher";
import { buttonClass } from "@/components/ui/button";
import { IconBell, IconChat, IconChevron, IconGrid, IconHeart, IconReceipt, IconUser } from "@/components/ui/icons";
import { hasEmailCenter } from "@/lib/data/features";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/lib/actions/auth";
import { categoryArt } from "@/lib/media";
import { getMyWorkspaces, getProfile, isStaff } from "@/lib/session";

export const metadata: Metadata = { robots: { index: false } };
const row = "flex min-h-14 items-center gap-3 px-4 font-semibold hover:bg-mist";

export default async function Account({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const tq = await getTranslations("quotes");
  const t = await getTranslations("app");
  const profile = await getProfile();
  if (!profile) {
    return (
      <>
        <SiteHeader />
        <main id="main" className="mx-auto grid max-w-md justify-items-center gap-4 px-5 pt-12 pb-24 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={categoryArt("social-media")} alt="" className="w-52" />
          <h1 className="text-2xl font-extrabold">{t("loginTitle")}</h1>
          <p className="text-ink-soft">{t("loginBody")}</p>
          <Link href="/login?next=/account" className={buttonClass("primary", "lg")}>{t("loginCta")}</Link>
        </main>
      </>
    );
  }
  const ws = await getMyWorkspaces();
  const tn = await getTranslations("notifs");
  const email = await hasEmailCenter();
  const unread = email ? (await (await createClient()).from("notifications").select("id", { count: "exact", head: true }).eq("user_id", profile.id).is("read_at", null)).count ?? 0 : 0;
  const business = ws.filter((w) => w.business_types.some((b) => b !== "customer") || w.vendor_status !== "none");
  const support = ws[0];
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-xl px-5 pt-6 pb-24 sm:pt-10">
        <div className="flex items-center gap-4">
          <span aria-hidden className="grid size-16 place-items-center rounded-full bg-mist text-2xl font-bold">{(profile.full_name ?? profile.email)[0]}</span>
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-extrabold">{profile.full_name ?? t("accountTitle")}</h1>
            <p className="truncate text-sm text-ink-soft" dir="ltr">{profile.email}</p>
          </div>
        </div>

        <ul className="mt-6 divide-y divide-line overflow-hidden rounded-[20px] bg-paper ring-1 ring-line">
          {email && <li><Link href="/notifications" className={row}><IconBell className="size-5" />{tn("title")}{unread > 0 && <span className="rounded-full bg-tunnel px-2 py-0.5 text-xs font-bold text-paper" data-testid="unread">{unread}</span>}<IconChevron className="ms-auto size-4 text-ink-soft" /></Link></li>}
          {email && <li><Link href="/account/notifications" className={row}><IconBell className="size-5" />{tn("settings")}<IconChevron className="ms-auto size-4 text-ink-soft" /></Link></li>}
          {email && (await hasCampaigns()) && <li><Link href="/campaigns" className={row}><IconGrid className="size-5" />{(await getTranslations("campaigns"))("title")}<IconChevron className="ms-auto size-4 text-ink-soft" /></Link></li>}
          <li><Link href="/account/security" className={row}><IconUser className="size-5" />{(await getTranslations("mfa"))("title")}<IconChevron className="ms-auto size-4 text-ink-soft" /></Link></li>
          <li><Link href="/orders" className={row}><IconReceipt className="size-5" />{t("myOrders")}<IconChevron className="ms-auto size-4 text-ink-soft" /></Link></li>
          <li><Link href="/quotes" className={row}><IconReceipt className="size-5" />{tq("title")}<IconChevron className="ms-auto size-4 text-ink-soft" /></Link></li>
          <li><Link href="/messages" className={row}><IconChat className="size-5" />{t("myMessages")}<IconChevron className="ms-auto size-4 text-ink-soft" /></Link></li>
          <li><Link href="/favorites" className={row}><IconHeart className="size-5" />{t("favoritesTitle")}<IconChevron className="ms-auto size-4 text-ink-soft" /></Link></li>
          {support && <li><Link href={`/app/${support.slug}/support`} className={row}><IconUser className="size-5" />{t("mySupport")}<IconChevron className="ms-auto size-4 text-ink-soft" /></Link></li>}
        </ul>

        {(business.length > 0 || isStaff(profile)) && (
          <ul className="mt-5 grid gap-3">
            {business.map((w) => (
              <li key={w.id}>
                <Link href={`/app/${w.slug}`} className="flex items-center gap-3 rounded-[20px] p-4 ring-1 ring-line hover:ring-ink">
                  <IconGrid className="size-6 shrink-0" />
                  <span className="min-w-0"><span className="block font-bold">{t("businessCenter")} · {w.name}</span><span className="block text-sm text-ink-soft">{t("businessCenterHint")}</span></span>
                  <IconChevron className="ms-auto size-4 shrink-0" />
                </Link>
              </li>
            ))}
            {isStaff(profile) && <li><Link href="/admin" className="flex items-center gap-3 rounded-[20px] p-4 font-bold ring-1 ring-line hover:ring-ink">{t("adminLink")}<IconChevron className="ms-auto size-4" /></Link></li>}
          </ul>
        )}

        <div className="mt-5 flex items-center justify-between gap-3 rounded-[20px] bg-paper p-4 ring-1 ring-line">
          <span className="font-semibold">{t("language")}</span>
          <LocaleSwitcher />
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <Link href="/legal/customer_terms" className="text-sm text-ink-soft underline">{t("legal")}</Link>
          <form action={signOut}><button className={buttonClass("ghost", "sm", "text-bad")}>{t("logout")}</button></form>
        </div>
      </main>
    </>
  );
}
