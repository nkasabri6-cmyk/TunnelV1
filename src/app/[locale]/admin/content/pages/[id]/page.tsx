import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { L10nFields } from "@/components/admin/l10n-fields";
import { SiteForm } from "@/components/admin/site-form";
import { saveLanding } from "@/lib/actions/site-content";
import { getCategoryTree } from "@/lib/data/catalog";
import { localName } from "@/lib/domain/localized";
import { BUSINESS_TYPES } from "@/lib/domain/validation";
import { getProfile } from "@/lib/session";
import { hasSiteContent, type L10n, type LandingPage } from "@/lib/site-content";
import { createClient } from "@/lib/supabase/server";

/** Landing page editor: texts in three languages and the blocks shown on the page. */
export default async function LandingEditor({ params }: { params: Promise<{ locale: Locale; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const me = await getProfile();
  if (!me || !["super_admin", "admin"].includes(me.platform_role) || !(await hasSiteContent())) notFound();
  const supabase = await createClient();
  let p: LandingPage | null = null;
  if (id !== "new") {
    if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
    const { data } = await supabase.from("landing_pages").select("*").eq("id", id).maybeSingle();
    if (!data) notFound();
    p = data as LandingPage;
  }
  const t = await getTranslations("siteContent");
  const tb = await getTranslations("businessTypes");
  const tree = await getCategoryTree();
  const sec = p?.sections ?? [];
  const texts = sec.filter((s) => s.type === "text").map((s) => (s as { body: L10n }).body);
  const chosen = (type: string) => new Set(((sec.find((s) => s.type === type) as { items?: string[] } | undefined)?.items) ?? []);
  const cats = chosen("categories"); const services = chosen("services"); const types = chosen("businesses");
  const input = "h-10 rounded-[10px] border border-line bg-paper px-3";
  const box = "rounded-[16px] p-4 ring-1 ring-line";
  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/admin/content" className="text-sm font-semibold text-tunnel hover:underline">← {t("adminTitle")}</Link>
      <h1 className="mt-2 text-4xl font-extrabold [overflow-wrap:anywhere]">{p ? t("editPage") : t("newPage")}</h1>
      <div className="mt-6"><SiteForm action={saveLanding} submit={t("save")} testId="landing-form">
        {p && <input type="hidden" name="id" value={p.id} />}
        <div className="grid gap-3 sm:grid-cols-4 [&>*]:min-w-0">
          <label className="grid gap-1 text-sm font-semibold">{t("slug")}<input name="slug" required dir="ltr" pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={60} defaultValue={p?.slug ?? ""} className={input} /></label>
          <label className="grid gap-1 text-sm font-semibold">{t("kind")}<select name="kind" defaultValue={p?.kind ?? "solution"} className={input}>{["solution", "business_type", "promotion"].map((x) => <option key={x} value={x}>{t(`kind_${x}`)}</option>)}</select></label>
          <label className="grid gap-1 text-sm font-semibold">{t("status")}<select name="status" defaultValue={p?.status ?? "draft"} className={input}>{["draft", "published"].map((x) => <option key={x} value={x}>{t(`st_${x}`)}</option>)}</select></label>
          <label className="grid gap-1 text-sm font-semibold">{t("tone")}<select name="tone" defaultValue={p?.tone ?? "cassis"} className={input}>{["cassis", "blue", "cream"].map((x) => <option key={x} value={x}>{t(`tone_${x}`)}</option>)}</select></label>
          <label className="grid gap-1 text-sm font-semibold">{t("starts")}<input name="starts" type="date" defaultValue={p?.starts_on ?? ""} className={input} /></label>
          <label className="grid gap-1 text-sm font-semibold">{t("ends")}<input name="ends" type="date" defaultValue={p?.ends_on ?? ""} className={input} /></label>
        </div>
        <L10nFields name="title" label={t("title")} value={p?.title} max={120} />
        <L10nFields name="intro" label={t("intro")} value={p?.intro} area max={600} />
        <div className={box}><L10nFields name="text1" label={t("text", { n: 1 })} value={texts[0]} area max={2000} /></div>
        <fieldset className={box}><legend className="px-1 text-sm font-semibold">{t("blockCategories")}</legend>
          <div className="mt-2 grid gap-1.5 sm:grid-cols-3">{tree.map((c) => <label key={c.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="categories" value={c.id} defaultChecked={cats.has(c.id)} className="size-4" />{localName(c, locale)}</label>)}</div>
        </fieldset>
        <div className={box}><L10nFields name="text2" label={t("text", { n: 2 })} value={texts[1]} area max={2000} /></div>
        <fieldset className={box}><legend className="px-1 text-sm font-semibold">{t("blockBusinesses")}</legend>
          <div className="mt-2 grid gap-1.5 sm:grid-cols-3">{BUSINESS_TYPES.filter((x) => x !== "customer").map((x) => <label key={x} className="flex items-center gap-2 text-sm"><input type="checkbox" name="types" value={x} defaultChecked={types.has(x)} className="size-4" />{tb(x)}</label>)}</div>
        </fieldset>
        <fieldset className={box}><legend className="px-1 text-sm font-semibold">{t("blockServices")}</legend>
          <div className="mt-2 grid gap-1.5 sm:grid-cols-3">{tree.flatMap((c) => c.children).map((c) => <label key={c.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="services" value={c.id} defaultChecked={services.has(c.id)} className="size-4" />{localName(c, locale)}</label>)}</div>
        </fieldset>
        <label className={`${box} flex items-center gap-2 font-semibold`}><input type="checkbox" name="deals" defaultChecked={sec.some((s) => s.type === "deals")} className="size-5" />{t("blockDeals")}</label>
        <div className={box}><L10nFields name="text3" label={t("text", { n: 3 })} value={texts[2]} area max={2000} /></div>
      </SiteForm></div>
      {p?.status === "published" && <p className="mt-4"><Link href={`/l/${p.slug}`} className="font-semibold text-tunnel underline">{t("view")}</Link></p>}
    </div>
  );
}
