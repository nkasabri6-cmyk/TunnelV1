import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { buttonClass } from "@/components/ui/button";
import { Notice, StatusPill } from "@/components/ui/notice";
import { DOC_KINDS, docTone } from "@/lib/data/biz";
import { shekelFmt } from "@/lib/domain/documents";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Row = { id: string; kind: string; number: number; status: string; total: number; issue_date: string; valid_until: string | null; contacts: { name: string } | null; projects: { title: string } | null };

export default async function DocumentsPage({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ kind?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("biz");
  const format = await getFormatter();
  if (!can("orders.view") && !can("finance.view")) return <Notice tone="warn">{t("noAccess")}</Notice>;
  const k = (await searchParams).kind;
  const kind = (DOC_KINDS as readonly string[]).includes(k ?? "") ? k! : "quote";
  const supabase = await createClient();
  const { data } = await supabase.from("biz_documents").select("id,kind,number,status,total,issue_date,valid_until,contacts(name),projects(title)")
    .eq("org_id", ws.id).eq("kind", kind).order("number", { ascending: false }).limit(500);
  const rows = (data ?? []) as unknown as Row[];
  const base = `/app/${ws.slug}/documents`;
  const tab = (on: boolean) => `inline-flex h-10 items-center rounded-full px-4 font-semibold ${on ? "bg-tunnel text-paper" : "hover:bg-ink/5"}`;
  const open = rows.filter((r) => r.status === "sent").reduce((s, r) => s + r.total, 0);
  const won = rows.filter((r) => r.status === "accepted" || r.status === "paid").reduce((s, r) => s + r.total, 0);

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="display text-5xl text-tunnel">{t("documentsTitle")}</h1>
        {can("orders.manage") && <Link href={`${base}/new?kind=${kind}`} className={buttonClass("primary")}>{t(`new_${kind}`)}</Link>}
      </div>
      <p className="mt-3 max-w-[64ch] text-ink-soft">{t("documentsIntro")}</p>
      <nav className="mt-6 flex flex-wrap gap-2">
        {DOC_KINDS.map((d) => <Link key={d} href={`${base}?kind=${d}`} className={tab(d === kind)}>{t(`docs_${d}`)}</Link>)}
      </nav>
      {kind === "invoice_record" && <div className="mt-5"><Notice>{t("invoiceRecordNotice")}</Notice></div>}
      {rows.length > 0 && (
        <p className="mt-5 flex flex-wrap gap-x-8 gap-y-1 text-ink-soft">
          <span>{t("awaitingReply")}: <strong className="tabular-nums text-ink">{shekelFmt(open, locale)}</strong></span>
          <span>{kind === "invoice_record" ? t("paidTotal") : t("acceptedTotal")}: <strong className="tabular-nums text-ink">{shekelFmt(won, locale)}</strong></span>
        </p>
      )}
      {rows.length === 0 ? (
        <div className="mt-10 rounded-[var(--radius-panel)] border border-dashed border-line p-8 text-center">
          <p className="text-ink-soft">{t(`noDocs_${kind}`)}</p>
          {can("orders.manage") && <Link href={`${base}/new?kind=${kind}`} className={`${buttonClass("quiet")} mt-4`}>{t(`new_${kind}`)}</Link>}
        </div>
      ) : (
        <table className="mt-6 w-full text-start">
          <thead className="border-b border-line text-sm text-ink-soft">
            <tr><th className="py-2 text-start font-medium">{t("number")}</th><th className="py-2 text-start font-medium">{t("client")}</th>
              <th className="hidden py-2 text-start font-medium sm:table-cell">{t("issueDate")}</th><th className="py-2 text-end font-medium">{t("total")}</th><th className="py-2 text-end font-medium">{t("status")}</th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-sheet">
                <td className="py-3"><Link href={`${base}/${r.id}`} className="font-bold text-tunnel hover:underline tabular-nums">{r.number}</Link></td>
                <td className="py-3">{r.contacts?.name ?? "—"}{r.projects && <span className="block text-sm text-ink-soft">{r.projects.title}</span>}</td>
                <td className="hidden py-3 text-ink-soft sm:table-cell">{format.dateTime(new Date(r.issue_date), { dateStyle: "medium" })}</td>
                <td className="py-3 text-end font-semibold tabular-nums">{shekelFmt(r.total, locale)}</td>
                <td className="py-3 text-end"><StatusPill status={docTone(r.status)}>{t(`dstatus_${r.status}`)}</StatusPill></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
