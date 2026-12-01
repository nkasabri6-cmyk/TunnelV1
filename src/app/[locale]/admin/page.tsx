import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { createClient } from "@/lib/supabase/server";
import { getCategoryTree } from "@/lib/data/catalog";

export default async function AdminOverview({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("admin");
  const supabase = await createClient();
  const head = { count: "exact" as const, head: true };
  const [users, orgs, pending, vendors, tree] = await Promise.all([
    supabase.from("profiles").select("*", head),
    supabase.from("organizations").select("*", head),
    supabase.from("vendor_applications").select("*", head).eq("status", "pending"),
    supabase.from("organizations").select("*", head).eq("vendor_status", "approved"),
    getCategoryTree(),
  ]);
  const stats = [
    { label: t("statUsers"), value: users.count },
    { label: t("statOrgs"), value: orgs.count },
    { label: t("statPending"), value: pending.count, href: "/admin/vendors" },
    { label: t("statVendors"), value: vendors.count },
  ];
  const total = tree.reduce((n, c) => n + 1 + c.children.length, 0);
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="display text-5xl">{t("overview")}</h1>
      <dl className="mt-8 grid grid-cols-2 border-y-2 border-ink lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="border-line p-5 [&:not(:last-child)]:border-e">
            <dt className="text-sm text-ink-soft">{s.label}</dt>
            <dd className="mt-1 text-4xl font-black text-tunnel">
              {s.href ? <Link href={s.href} className="hover:underline">{s.value ?? 0}</Link> : s.value ?? 0}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-8 text-ink-soft">{t("categoriesSub", { count: total })}</p>
    </div>
  );
}
