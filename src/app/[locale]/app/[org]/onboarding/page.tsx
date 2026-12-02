import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { IconCheck, IconChevron } from "@/components/ui/icons";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

/**
 * Business onboarding: a checklist computed from real data (nothing is ticked by hand).
 * The store goes public only after TUNNEL reviews it — account approval and store publishing are separate.
 */
export default async function Onboarding({ params }: { params: Promise<{ locale: Locale; org: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!can("vendor.manage") && !can("org.manage")) notFound();
  const t = await getTranslations("onboarding");
  const supabase = await createClient();
  const [page, offers, works, members, app] = await Promise.all([
    supabase.from("vendor_pages").select("about, logo_path, cover_path, tagline").eq("org_id", ws.id).maybeSingle(),
    supabase.from("offerings").select("id", { count: "exact", head: true }).eq("org_id", ws.id),
    supabase.from("portfolio_items").select("id", { count: "exact", head: true }).eq("org_id", ws.id),
    supabase.from("memberships").select("user_id", { count: "exact", head: true }).eq("org_id", ws.id),
    supabase.from("vendor_applications").select("status").eq("org_id", ws.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const p = page.data;
  const base = `/app/${ws.slug}`;
  const steps = [
    { key: "details", done: !!ws.name && !!app.data, href: `${base}/sell` },
    { key: "brand", done: !!(p?.logo_path && p?.cover_path), href: `${base}/sell` },
    { key: "about", done: !!(p?.about && p.about.length >= 40), href: `${base}/sell` },
    { key: "product", done: (offers.count ?? 0) > 0, href: `${base}/catalog` },
    { key: "portfolio", done: (works.count ?? 0) > 0, href: `${base}/portfolio` },
    { key: "team", done: (members.count ?? 0) > 1, href: `${base}/team`, optional: true },
  ];
  const required = steps.filter((s) => !s.optional);
  const doneCount = required.filter((s) => s.done).length;
  const status = ws.vendor_status as string;
  const review = status === "approved" ? "live" : status === "suspended" ? "suspended" : app.data?.status === "needs_info" ? "needsInfo" : "waiting";
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-[clamp(1.8rem,5vw,2.4rem)] font-extrabold leading-tight tracking-[-0.01em]">{t("title", { name: ws.name })}</h1>
      <p className="mt-2 text-ink-soft">{t("sub")}</p>
      <div className="mt-6 rounded-[20px] bg-paper p-5 ring-1 ring-line">
        <div className="flex items-center justify-between gap-3">
          <p className="font-bold">{t("progress", { done: doneCount, total: required.length })}</p>
          <span className={`rounded-full px-3 py-1 text-sm font-semibold ${review === "live" ? "bg-ok/10 text-ok" : review === "suspended" ? "bg-wine-tint text-wine" : "bg-mist"}`}>{t(`review_${review}`)}</span>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-mist" role="progressbar" aria-valuemin={0} aria-valuemax={required.length} aria-valuenow={doneCount}>
          <div className="h-full rounded-full bg-tunnel" style={{ width: `${(doneCount / required.length) * 100}%` }} />
        </div>
        <p className="mt-3 text-sm text-ink-soft">{t(`reviewBody_${review}`)}</p>
      </div>
      <ol className="mt-6 grid gap-3">
        {steps.map((s, i) => (
          <li key={s.key}>
            <Link href={s.href} className="group flex items-center gap-4 rounded-[18px] bg-paper p-4 ring-1 ring-line hover:ring-ink">
              <span aria-hidden className={`grid size-9 shrink-0 place-items-center rounded-full font-bold ${s.done ? "bg-ink text-paper" : "bg-mist"}`}>
                {s.done ? <IconCheck className="size-5" /> : i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{t(`${s.key}Title`)}{s.optional && <span className="ms-2 text-sm font-normal text-ink-soft">{t("optional")}</span>}</span>
                <span className="block text-ink-soft">{t(`${s.key}Body`)}</span>
              </span>
              <span className="sr-only">{s.done ? t("done") : t("todo")}</span>
              <IconChevron className="size-5 shrink-0" />
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
