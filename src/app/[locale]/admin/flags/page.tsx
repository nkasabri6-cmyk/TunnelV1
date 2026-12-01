import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { buttonClass } from "@/components/ui/button";
import { toggleFlag } from "@/lib/actions/admin";
import { getProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export default async function FlagsPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("admin");
  const profile = await getProfile();
  const editable = profile?.platform_role === "super_admin";
  const supabase = await createClient();
  const { data: flags } = await supabase.from("feature_flags").select("key,enabled,description").order("key");
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="display text-5xl">{t("flags")}</h1>
      <p className="mt-3 max-w-[64ch] text-ink-soft">{t("flagsSub")}</p>
      <ul className="mt-8 divide-y divide-line border-y border-line">
        {(flags ?? []).map((f) => (
          <li key={f.key} className="flex flex-wrap items-center justify-between gap-4 py-4">
            <span className="grid">
              <code className="font-bold" dir="ltr">{f.key}</code>
              <span className="text-sm text-ink-soft" dir="ltr">{f.description}</span>
            </span>
            <span className="flex items-center gap-3">
              <span className={`rounded-full px-3 py-1 text-sm font-semibold ${f.enabled ? "bg-ok/12 text-ok" : "bg-ink/6 text-ink-soft"}`}>{f.enabled ? t("on") : t("off")}</span>
              {editable && (
                <form action={toggleFlag}>
                  <input type="hidden" name="key" value={f.key} /><input type="hidden" name="enabled" value={String(f.enabled)} />
                  <button className={buttonClass("quiet", "sm")}>{t("toggle")}</button>
                </form>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
