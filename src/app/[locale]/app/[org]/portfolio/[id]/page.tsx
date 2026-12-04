import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { NetForm } from "@/components/network/buttons";
import { TextField } from "@/components/ui/field";
import { addCredit } from "@/lib/actions/network";
import { hasCreativeNetwork } from "@/lib/data/features";
import { PortfolioEditor } from "@/components/portfolio/portfolio-editor";
import { getCategoryTree } from "@/lib/data/catalog";
import { localName } from "@/lib/domain/localized";
import type { PortfolioItem } from "@/lib/data/portfolio";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export default async function PortfolioEdit({ params }: { params: Promise<{ locale: Locale; org: string; id?: string }> }) {
  const { locale, org, id } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!can("catalog.manage")) notFound();
  let item: PortfolioItem | undefined;
  if (id) {
    if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
    const supabase = await createClient();
    const { data } = await supabase.from("portfolio_items").select("*").eq("id", id).eq("org_id", ws.id).maybeSingle();
    if (!data) notFound();
    item = data as PortfolioItem;
  }
  const tree = await getCategoryTree();
  const categories = tree.flatMap((top) => top.children.map((c) => ({ id: c.id, name: `${localName(top, locale)} / ${localName(c, locale)}` })));
  const t = await getTranslations("portfolio");
  return (
    <div className="mx-auto max-w-3xl">
      <Link href={`/app/${ws.slug}/portfolio`} className="text-sm font-semibold text-tunnel hover:underline">← {t("title")}</Link>
      <h1 className="mt-4 display text-4xl text-tunnel sm:text-5xl">{item ? item.title : t("new")}</h1>
      <div className="mt-8"><PortfolioEditor orgId={ws.id} slug={ws.slug} categories={categories} item={item} network={await hasCreativeNetwork()} /></div>
      {item && (await hasCreativeNetwork()) && await (async () => {
        const tn = await getTranslations("network");
        const supabase = await createClient();
        const { data: cr } = await supabase.from("work_credits").select("org_id, role, status").eq("item_id", item.id);
        const rows = (cr ?? []) as { org_id: string; role: string; status: string }[];
        const { data: names } = rows.length ? await supabase.rpc("org_display_names", { p_ids: rows.map((r) => r.org_id) }) : { data: [] };
        const nm = new Map(((names ?? []) as { id: string; name: string }[]).map((n) => [n.id, n.name]));
        return (
          <section className="mt-10 rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line" data-testid="credits-manage">
            <h2 className="text-lg font-bold">{tn("credits")}</h2>
            {rows.length > 0 && <ul className="mt-2 grid gap-1 text-sm">{rows.map((r) => <li key={r.org_id}><b>{nm.get(r.org_id) ?? "—"}</b> · {r.role} · {tn(`cr_${r.status}`)}</li>)}</ul>}
            <NetForm action={addCredit} submit={tn("addCredit")} className="mt-3 grid gap-2 sm:grid-cols-2 sm:items-end">
              <input type="hidden" name="item" value={item.id} />
              <TextField name="slug" label={tn("creditSlug")} dir="ltr" required maxLength={60} />
              <TextField name="role" label={tn("creditRole")} required minLength={2} maxLength={60} />
            </NetForm>
          </section>
        );
      })()}
    </div>
  );
}
