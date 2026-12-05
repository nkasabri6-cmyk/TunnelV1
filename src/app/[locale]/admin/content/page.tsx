import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { L10nFields } from "@/components/admin/l10n-fields";
import { SiteForm } from "@/components/admin/site-form";
import { buttonClass } from "@/components/ui/button";
import { deleteBanner, saveBanner } from "@/lib/actions/site-content";
import { getCategoryTree } from "@/lib/data/catalog";
import { localName } from "@/lib/domain/localized";
import { getProfile } from "@/lib/session";
import { hasSiteContent, pick, type Banner, type LandingPage } from "@/lib/site-content";
import { createClient } from "@/lib/supabase/server";

type AdminBanner = Banner & { active: boolean; starts_on: string | null; ends_on: string | null };

/** Site content: banners on the home and category pages, and landing pages (solutions, business types, promotions). */
export default async function AdminContent({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const me = await getProfile();
  if (!me || !["super_admin", "admin"].includes(me.platform_role) || !(await hasSiteContent())) notFound();
  const t = await getTranslations("siteContent");
  const supabase = await createClient();
  const [{ data: bs }, { data: ps }, tree] = await Promise.all([
    supabase.from("site_banners").select("*").order("placement").order("sort"),
    supabase.from("landing_pages").select("*").order("updated_at", { ascending: false }),
    getCategoryTree(),
  ]);
  const banners = (bs ?? []) as AdminBanner[];
  const pages = (ps ?? []) as LandingPage[];
  const cats = tree.flatMap((c) => [c, ...c.children]);
  const today = new Date().toISOString().slice(0, 10);
  const live = (b: AdminBanner) => b.active && (!b.starts_on || b.starts_on <= today) && (!b.ends_on || b.ends_on >= today);
  const input = "h-10 rounded-[10px] border border-line bg-paper px-3";
  const fields = (b?: AdminBanner) => (
    <>
      {b && <input type="hidden" name="id" value={b.id} />}
      <div className="grid gap-3 sm:grid-cols-3 [&>*]:min-w-0">
        <label className="grid gap-1 text-sm font-semibold">{t("placement")}
          <select name="placement" defaultValue={b?.placement ?? "home_top"} className={input}>{["home_top", "home_mid", "category"].map((x) => <option key={x} value={x}>{t(`pl_${x}`)}</option>)}</select></label>
        <label className="grid gap-1 text-sm font-semibold">{t("category")}
          <select name="category" defaultValue={b?.category_id ?? ""} className={input}><option value="">—</option>{cats.map((c) => <option key={c.id} value={c.id}>{localName(c, locale)}</option>)}</select></label>
        <label className="grid gap-1 text-sm font-semibold">{t("tone")}
          <select name="tone" defaultValue={b?.tone ?? "cassis"} className={input}>{["cassis", "blue", "cream"].map((x) => <option key={x} value={x}>{t(`tone_${x}`)}</option>)}</select></label>
      </div>
      <L10nFields name="title" label={t("title")} value={b?.title} max={120} />
      <L10nFields name="body" label={t("body")} value={b?.body} max={300} />
      <L10nFields name="cta" label={t("cta")} value={b?.cta} max={40} />
      <div className="grid gap-3 sm:grid-cols-4 [&>*]:min-w-0">
        <label className="grid gap-1 text-sm font-semibold">{t("href")}<input name="href" dir="ltr" defaultValue={b?.href ?? ""} placeholder="/l/winter" className={input} /></label>
        <label className="grid gap-1 text-sm font-semibold">{t("starts")}<input name="starts" type="date" defaultValue={b?.starts_on ?? ""} className={input} /></label>
        <label className="grid gap-1 text-sm font-semibold">{t("ends")}<input name="ends" type="date" defaultValue={b?.ends_on ?? ""} className={input} /></label>
        <label className="grid gap-1 text-sm font-semibold">{t("sort")}<input name="sort" type="number" min={0} max={999} defaultValue={b?.sort ?? 0} className={input} /></label>
      </div>
      <label className="flex items-center gap-2 font-semibold"><input type="checkbox" name="active" defaultChecked={b?.active ?? false} className="size-5" />{t("active")}</label>
    </>
  );
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-4xl font-extrabold [overflow-wrap:anywhere] sm:text-5xl">{t("adminTitle")}</h1>
      <p className="mt-2 max-w-[70ch] text-ink-soft">{t("adminLead")}</p>

      <section className="mt-10" aria-labelledby="pages-h">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="pages-h" className="text-2xl font-extrabold">{t("pages")}</h2>
          <Link href="/admin/content/pages/new" className={buttonClass("primary", "sm")} data-testid="new-page">{t("newPage")}</Link>
        </div>
        {pages.length === 0 ? <p className="mt-3 text-ink-soft">{t("noPages")}</p> : (
          <ul className="mt-4 divide-y divide-line border-y border-line" data-testid="pages">
            {pages.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3" data-page={p.slug}>
                <span className="min-w-0"><Link href={`/admin/content/pages/${p.id}`} className="font-bold hover:underline">{pick(p.title, locale)}</Link>
                  <span className="block text-sm text-ink-soft" dir="ltr">/l/{p.slug}</span></span>
                <span className="flex items-center gap-2 text-sm">
                  <span className="rounded-full bg-mist px-2.5 py-0.5 font-semibold">{t(`kind_${p.kind}`)}</span>
                  <span className={`rounded-full px-2.5 py-0.5 font-semibold ${p.status === "published" ? "bg-ok/10 text-ok" : "bg-mist"}`}>{t(`st_${p.status}`)}</span>
                  {p.status === "published" && <Link href={`/l/${p.slug}`} className="font-semibold text-tunnel underline">{t("view")}</Link>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-12" aria-labelledby="banners-h">
        <h2 id="banners-h" className="text-2xl font-extrabold">{t("banners")}</h2>
        {banners.length === 0 && <p className="mt-3 text-ink-soft">{t("noBanners")}</p>}
        <ul className="mt-4 grid gap-3" data-testid="banners">
          {banners.map((b) => (
            <li key={b.id} data-banner-row={pick(b.title, "he")} className="rounded-[16px] bg-sheet p-4 ring-1 ring-line">
              <details>
                <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2">
                  <span className="font-bold [overflow-wrap:anywhere]">{pick(b.title, locale)}</span>
                  <span className="flex items-center gap-2 text-sm">
                    <span className="rounded-full bg-mist px-2.5 py-0.5">{t(`pl_${b.placement}`)}</span>
                    <span className={`rounded-full px-2.5 py-0.5 font-semibold ${live(b) ? "bg-ok/10 text-ok" : "bg-mist"}`}>{live(b) ? t("live") : t("notLive")}</span>
                  </span>
                </summary>
                <div className="mt-4"><SiteForm action={saveBanner} submit={t("save")}>{fields(b)}</SiteForm></div>
                <div className="mt-3"><SiteForm action={deleteBanner} submit={t("delete")} variant="ghost"><input type="hidden" name="id" value={b.id} /></SiteForm></div>
              </details>
            </li>
          ))}
        </ul>
        <details className="mt-4 rounded-[16px] p-4 ring-1 ring-line" data-testid="new-banner">
          <summary className="cursor-pointer font-bold text-tunnel">+ {t("newBanner")}</summary>
          <div className="mt-4"><SiteForm action={saveBanner} submit={t("create")}>{fields()}</SiteForm></div>
        </details>
      </section>
    </div>
  );
}
