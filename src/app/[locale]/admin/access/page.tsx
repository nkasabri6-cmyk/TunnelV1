import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { buttonClass } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { addEarlyAccess, removeEarlyAccess } from "@/lib/actions/admin";
import { createClient } from "@/lib/supabase/server";

export default async function AccessPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("admin");
  const supabase = await createClient();
  const { data } = await supabase.from("early_access").select("email,note,created_at").order("created_at", { ascending: false });
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="display text-5xl">{t("access")}</h1>
      <p className="mt-3 text-ink-soft">{t("accessSub")}</p>
      <form action={addEarlyAccess} className="mt-8 flex flex-wrap items-end gap-3">
        <label className="grid gap-1.5"><span className="font-semibold">{t("email")}</span>
          <input name="email" type="email" required dir="ltr" className="h-11 w-72 rounded-[var(--radius-field)] border border-line bg-sheet px-3" /></label>
        <label className="grid gap-1.5"><span className="font-semibold">{t("ruleNote")}</span>
          <input name="note" maxLength={200} className="h-11 w-56 rounded-[var(--radius-field)] border border-line bg-sheet px-3" /></label>
        <SubmitButton>{t("addEmail")}</SubmitButton>
      </form>
      {(data?.length ?? 0) === 0 ? <p className="mt-8 text-ink-soft">{t("listEmpty")}</p> : (
        <ul className="mt-8 divide-y divide-line border-y border-line">
          {data!.map((r) => (
            <li key={r.email} className="flex items-center justify-between gap-3 py-3">
              <span><span dir="ltr" className="font-semibold">{r.email}</span>{r.note && <span className="ms-3 text-sm text-ink-soft">{r.note}</span>}</span>
              <form action={removeEarlyAccess}><input type="hidden" name="email" value={r.email} /><button className={buttonClass("danger", "sm")}>{t("removeEmail")}</button></form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
