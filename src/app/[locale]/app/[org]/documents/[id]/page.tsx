import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { DocumentEditor, type DocValues } from "@/components/biz/document-editor";
import { buttonClass } from "@/components/ui/button";
import { Notice, StatusPill } from "@/components/ui/notice";
import { contactLabel, docTone, getContactOptions, getProjectOptions } from "@/lib/data/biz";
import { shekelFmt } from "@/lib/domain/documents";
import { requireWorkspace } from "@/lib/session";
import { DocPayments } from "@/components/finance/doc-payments";
import { hasFinanceCenter } from "@/lib/data/features";
import { createClient } from "@/lib/supabase/server";

export default async function DocumentPage({ params }: { params: Promise<{ locale: Locale; org: string; id: string }> }) {
  const { locale, org, id } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("biz");
  if (!can("orders.view") && !can("finance.view")) return <Notice tone="warn">{t("noAccess")}</Notice>;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const { data: d } = await supabase.from("biz_documents").select("*").eq("id", id).eq("org_id", ws.id).maybeSingle();
  if (!d) notFound();
  const base = `/app/${ws.slug}/documents`;
  const payments = d.kind === "invoice_record" && can("finance.view") && (await hasFinanceCenter())
    ? <DocPayments orgId={ws.id} doc={{ id: d.id, total: d.total, status: d.status, due_date: d.due_date ?? null }} locale={locale} manage={can("finance.manage")} /> : null;
  const head = (
    <>
      <Link href={`${base}?kind=${d.kind}`} className="text-sm font-semibold text-tunnel hover:underline print:hidden">{t("backToDocuments")}</Link>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="display text-4xl text-tunnel">{t(`doc_${d.kind}`)} <span className="tabular-nums">{d.number}</span></h1>
          <StatusPill status={docTone(d.status)}>{t(`dstatus_${d.status}`)}</StatusPill>
        </div>
        <Link href={`${base}/${d.id}/print`} className={buttonClass("quiet", "sm")}>{t("printView")}</Link>
      </div>
    </>
  );
  if (!can("orders.manage")) {
    return (
      <div className="mx-auto max-w-5xl">{head}
        <p className="mt-6 text-2xl font-extrabold tabular-nums">{shekelFmt(d.total, locale)}</p>
        <div className="mt-4"><Notice>{t("viewOnly")}</Notice></div>
        {payments}
      </div>
    );
  }
  const [clients, projects] = await Promise.all([can("clients.view") ? getContactOptions(ws.id, ["client", "lead"]) : [], getProjectOptions(ws.id)]);
  return (
    <div className="mx-auto max-w-5xl">
      {head}
      <div className="mt-8">
        <DocumentEditor orgId={ws.id} orgSlug={ws.slug} value={d as DocValues}
          clients={clients.map((c) => ({ id: c.id, label: contactLabel(c) }))} projects={projects.map((p) => ({ id: p.id, label: p.title }))} />
      </div>
      {payments}
    </div>
  );
}
