import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { SAForm } from "@/components/admin/sa-form";
import { saveCategory } from "@/lib/actions/super-admin";
import { hasSuperAdmin } from "@/lib/data/features";
import { requireStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type C = { id: string; parent_id: string | null; slug: string; name_he: string; name_ar: string; name_en: string; sort: number; is_active: boolean };
const input = "h-9 min-w-0 w-full rounded-[var(--radius-field)] border border-line bg-paper px-2 text-sm";

function Fields({ c, t }: { c?: C; t: (k: string) => string }) {
  return (
    <div className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_5rem] [&>*]:min-w-0">
      <input name="he" defaultValue={c?.name_he} required minLength={2} maxLength={80} aria-label={t("nameHe")} placeholder={t("nameHe")} className={input} />
      <input name="ar" defaultValue={c?.name_ar} required minLength={2} maxLength={80} aria-label={t("nameAr")} placeholder={t("nameAr")} className={input} dir="rtl" />
      <input name="en" defaultValue={c?.name_en} required minLength={2} maxLength={80} aria-label={t("nameEn")} placeholder={t("nameEn")} className={input} dir="ltr" />
      <input name="sort" type="number" defaultValue={c?.sort ?? 100} aria-label={t("sort")} className={input} />
    </div>
  );
}

/** Categories and sub-categories in three languages; a hidden category stops showing in the marketplace. */
export default async function AdminCategories({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireStaff(locale, ["admin"]);
  if (!(await hasSuperAdmin())) notFound();
  const t = await getTranslations("sadmin");
  const tt = (k: string) => t(k);
  const supabase = await createClient();
  const { data } = await supabase.from("categories").select("id,parent_id,slug,name_he,name_ar,name_en,sort,is_active").order("sort").order("slug");
  const all = (data ?? []) as C[];
  const roots = all.filter((c) => !c.parent_id);
  const label = (c: C) => (locale === "ar" ? c.name_ar : locale === "en" ? c.name_en : c.name_he);
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="display text-5xl">{t("categoriesTitle")}</h1>
      <p className="mt-3 max-w-[70ch] text-ink-soft">{t("categoriesIntro")}</p>
      <ul className="mt-8 grid gap-3" data-testid="categories">
        {roots.map((r) => {
          const kids = all.filter((c) => c.parent_id === r.id);
          return (
            <li key={r.id} className="rounded-[var(--radius-panel)] bg-sheet p-4 ring-1 ring-line" data-category={r.slug}>
              <details>
                <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2"><span className="font-bold">{label(r)} <span dir="ltr" className="text-sm font-normal text-ink-soft">{r.slug}</span></span>
                  <span className="text-sm text-ink-soft">{t("subCount", { n: kids.length })}{r.is_active ? "" : ` · ${t("hidden")}`}</span></summary>
                <SAForm action={saveCategory} submit={t("save")} className="mt-3 grid gap-2">
                  <input type="hidden" name="id" value={r.id} /><Fields c={r} t={tt} />
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={r.is_active} className="size-4 accent-tunnel" />{t("visible")}</label>
                </SAForm>
                <ul className="mt-4 grid gap-2 border-s-2 border-line ps-4">
                  {kids.map((c) => (
                    <li key={c.id} data-category={c.slug}>
                      <SAForm action={saveCategory} submit={t("save")} className="grid gap-2 rounded-[12px] bg-paper p-3 ring-1 ring-line">
                        <p className="text-sm font-semibold" dir="ltr">{c.slug}</p>
                        <input type="hidden" name="id" value={c.id} /><Fields c={c} t={tt} />
                        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={c.is_active} className="size-4 accent-tunnel" />{t("visible")}</label>
                      </SAForm>
                    </li>
                  ))}
                </ul>
                <SAForm action={saveCategory} submit={t("addSub")} variant="quiet" className="mt-3 grid gap-2" testId={`addsub-${r.slug}`}>
                  <input type="hidden" name="parent" value={r.id} />
                  <input name="slug" required pattern="[a-z0-9-]{2,60}" aria-label={t("slug")} placeholder={t("slug")} className={input} dir="ltr" />
                  <Fields t={tt} />
                  <input type="hidden" name="active" value="on" />
                </SAForm>
              </details>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
