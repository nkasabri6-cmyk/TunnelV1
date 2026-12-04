import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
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
    </div>
  );
}
