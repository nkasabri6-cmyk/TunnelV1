import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { SAForm } from "@/components/admin/sa-form";
import { publishTerms } from "@/lib/actions/super-admin";
import { hasSuperAdmin } from "@/lib/data/features";
import { requireStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const DOCS = ["customer_terms", "vendor_agreement", "privacy", "cookies", "refunds", "commissions", "community"] as const;

/** Legal documents: which version is current, and publishing a new one (people accept per version). */
export default async function AdminTerms({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireStaff(locale, ["admin"]);
  if (!(await hasSuperAdmin())) notFound();
  const [t, format] = await Promise.all([getTranslations("sadmin"), getFormatter()]);
  const supabase = await createClient();
  const { data } = await supabase.from("terms_versions").select("doc_key,version,is_current,published_at").order("published_at", { ascending: false });
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="display text-5xl">{t("termsTitle")}</h1>
      <p className="mt-3 max-w-[70ch] text-ink-soft">{t("termsIntro")}</p>
      <ul className="mt-8 grid gap-3" data-testid="terms">
        {DOCS.map((d) => {
          const versions = (data ?? []).filter((v) => v.doc_key === d);
          const cur = versions.find((v) => v.is_current);
          return (
            <li key={d} className="rounded-[var(--radius-panel)] bg-sheet p-4 ring-1 ring-line" data-doc={d}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-bold">{t(`doc_${d}`)}</span>
                <span className="text-sm" data-current={cur?.version ?? ""}>{cur ? t("currentVersion", { v: cur.version, date: format.dateTime(new Date(cur.published_at), { dateStyle: "medium" }) }) : t("noVersion")}</span>
              </div>
              {versions.length > 1 && <p className="mt-1 text-xs text-ink-soft">{t("history", { list: versions.filter((v) => !v.is_current).map((v) => v.version).join(", ") })}</p>}
              <SAForm action={publishTerms} submit={t("publishVersion")} className="mt-3 flex flex-wrap items-end gap-2" testId={`publish-${d}`}>
                <input type="hidden" name="doc" value={d} />
                <input name="version" required placeholder="2027-01-01" pattern="\d{4}-\d{2}-\d{2}(\.\d+)?" aria-label={t("versionLabel")} dir="ltr" className="h-9 w-40 rounded-[var(--radius-field)] border border-line bg-paper px-2 text-sm" />
              </SAForm>
            </li>
          );
        })}
      </ul>
      <p className="mt-6 text-sm text-ink-soft">{t("termsNote")}</p>
    </div>
  );
}
