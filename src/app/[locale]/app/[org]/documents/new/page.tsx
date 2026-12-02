import { israelToday } from "@/lib/domain/dates";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { DocumentEditor } from "@/components/biz/document-editor";
import { Notice } from "@/components/ui/notice";
import { DOC_KINDS, contactLabel, getContactOptions, getProjectOptions } from "@/lib/data/biz";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export default async function NewDocumentPage({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ kind?: string; client?: string; project?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("biz");
  if (!can("orders.manage")) return <Notice tone="warn">{t("noAccess")}</Notice>;
  const sp = await searchParams;
  const kind = ((DOC_KINDS as readonly string[]).includes(sp.kind ?? "") ? sp.kind : "quote") as (typeof DOC_KINDS)[number];
  const supabase = await createClient();
  const [clients, projects, { data: o }] = await Promise.all([
    can("clients.view") ? getContactOptions(ws.id, ["client", "lead"]) : [], getProjectOptions(ws.id),
    supabase.from("organizations").select("vat_exempt").eq("id", ws.id).single(),
  ]);
  const today = israelToday();
  const in30 = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  return (
    <div className="mx-auto max-w-5xl">
      <Link href={`/app/${ws.slug}/documents?kind=${kind}`} className="text-sm font-semibold text-tunnel hover:underline">{t("backToDocuments")}</Link>
      <h1 className="display mt-3 text-4xl text-tunnel">{t(`new_${kind}`)}</h1>
      <p className="mt-2 max-w-[64ch] text-ink-soft">{t(`intro_${kind}`)}</p>
      <div className="mt-8">
        <DocumentEditor orgId={ws.id} orgSlug={ws.slug} clients={clients.map((c) => ({ id: c.id, label: contactLabel(c) }))} projects={projects.map((p) => ({ id: p.id, label: p.title }))}
          value={{ kind, client_id: clients.some((c) => c.id === sp.client) ? sp.client! : null, project_id: projects.some((p) => p.id === sp.project) ? sp.project! : null,
            status: "draft", issue_date: today, valid_until: kind === "quote" ? in30 : null, items: [], discount: 0, vat_exempt: !!o?.vat_exempt, notes: null, external_ref: null }} />
      </div>
    </div>
  );
}
