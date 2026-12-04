import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { JobForm } from "@/components/operations/job-form";
import { hasOperations } from "@/lib/data/features";
import { jobKindsFor } from "@/lib/domain/modules";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export default async function NewJob({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ kind?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!can("projects.manage") || !(await hasOperations())) notFound();
  const t = await getTranslations("ops");
  const supabase = await createClient();
  const [{ data: cl }, { data: pj }] = await Promise.all([
    supabase.from("contacts").select("id, name").eq("org_id", ws.id).eq("kind", "client").order("name").limit(200),
    supabase.from("projects").select("id, title").eq("org_id", ws.id).eq("status", "active").order("title").limit(200),
  ]);
  const kinds = jobKindsFor(ws.business_types);
  const start = new Date(); start.setDate(start.getDate() + 1); start.setHours(9, 0, 0, 0);
  const end = new Date(start); end.setHours(13);
  return (
    <div className="mx-auto min-w-0 max-w-4xl">
      <Link href={`/app/${ws.slug}/operations`} className="text-sm font-semibold text-tunnel underline">{t("title")}</Link>
      <h1 className="display mt-2 text-4xl text-tunnel">{t("newJob")}</h1>
      <div className="mt-6"><JobForm org={ws.id} slug={ws.slug} locale={locale} kinds={kinds} clients={(cl ?? []) as { id: string; name: string }[]} projects={(pj ?? []) as { id: string; title: string }[]}
        job={{ kind: kinds.includes((await searchParams).kind ?? "") ? (await searchParams).kind! : kinds[0], title: "", starts_at: start.toISOString(), ends_at: end.toISOString(), location: null, client_id: null, project_id: null, notes: null, checklist: [], measurements: [] }} /></div>
    </div>
  );
}
