import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { CommissionForm } from "@/components/admin/commission-form";
import { getCategoryTree } from "@/lib/data/catalog";
import { localName } from "@/lib/domain/localized";
import { createClient } from "@/lib/supabase/server";

export default async function CommissionsPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("admin");
  const format = await getFormatter();
  const supabase = await createClient();
  const { data: rules } = await supabase.from("commission_rules").select("id,scope,rate_bps,category_id,starts_at,ends_at,note,organizations(slug)").order("created_at", { ascending: false });
  const tree = await getCategoryTree();
  const cats = tree.flatMap((top) => [{ id: top.id, label: localName(top, locale) }, ...top.children.map((c) => ({ id: c.id, label: `${localName(top, locale)} / ${localName(c, locale)}` }))]);
  const catLabel = new Map(cats.map((c) => [c.id, c.label]));
  const d = (s: string) => format.dateTime(new Date(s), { dateStyle: "medium" });

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="display text-5xl">{t("commissions")}</h1>
      <p className="mt-3 max-w-[64ch] text-ink-soft">{t("commissionsSub")}</p>
      <div className="mt-8 overflow-x-auto rounded-[var(--radius-field)] ring-1 ring-line">
        <table className="w-full min-w-[640px] bg-sheet text-[0.95rem]">
          <thead className="bg-paper text-start text-sm"><tr>
            {["scope", "rate", "from", "until", "ruleNote"].map((k) => <th key={k} scope="col" className="p-3 text-start font-semibold">{t(k)}</th>)}
          </tr></thead>
          <tbody>
            {(rules ?? []).map((r) => {
              const org = (r.organizations as unknown as { slug: string } | null)?.slug;
              return (
                <tr key={r.id} className="border-t border-line">
                  <td className="p-3">{t(`scope_${r.scope}`)}{r.category_id ? ` — ${catLabel.get(r.category_id)}` : ""}{org ? ` — ${org}` : ""}</td>
                  <td className="p-3 font-bold" dir="ltr">{(r.rate_bps / 100).toFixed(1)}%</td>
                  <td className="p-3">{d(r.starts_at)}</td>
                  <td className="p-3">{r.ends_at ? d(r.ends_at) : t("open")}</td>
                  <td className="p-3 text-ink-soft">{r.note}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <section className="mt-10 rounded-[var(--radius-panel)] bg-sheet p-6 ring-1 ring-line">
        <h2 className="mb-5 text-xl font-extrabold">{t("addRule")}</h2>
        <CommissionForm categories={cats} today={new Date().toISOString().slice(0, 10)} />
      </section>
    </div>
  );
}
