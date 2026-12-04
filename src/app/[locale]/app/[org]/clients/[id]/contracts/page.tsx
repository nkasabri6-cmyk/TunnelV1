import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { CCForm } from "@/components/client-center/cc-form";
import { ClientHeader, loadClient } from "@/components/client-center/header";
import { SelectField, TextArea, TextField } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { cancelContract, renewContract, saveContract, sendContract } from "@/lib/actions/client-center";
import { CONTRACT_TONE } from "@/lib/client-center";
import { hasClientCenter } from "@/lib/data/features";
import { israelToday } from "@/lib/domain/dates";
import { shekelFmt } from "@/lib/domain/documents";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type K = { id: string; title: string; terms: string; status: string; starts_on: string; ends_on: string | null; monthly_fee: number | null; auto_renew: boolean; renewal_notice_days: number;
  brand_id: string | null; sent_at: string | null; signed_at: string | null; signed_name: string | null; terms_hash: string | null; renewed_from: string | null; signed_meta: { via?: string } | null };

function ContractFields({ t, brands, k, today }: { t: (k: string) => string; brands: { id: string; name: string }[]; k?: K; today: string }) {
  const sfx = k ? `-${k.id}` : "";
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
        <TextField id={`title${sfx}`} name="title" label={t("contractTitle")} defaultValue={k?.title} required minLength={2} maxLength={160} />
        <SelectField id={`brand${sfx}`} name="brand" label={t("brand")} defaultValue={k?.brand_id ?? ""}><option value="">—</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</SelectField>
        <TextField id={`starts${sfx}`} name="starts" type="date" label={t("startsOn")} defaultValue={k?.starts_on ?? today} required />
        <TextField id={`ends${sfx}`} name="ends" type="date" label={t("endsOn")} defaultValue={k?.ends_on ?? ""} />
        <TextField id={`fee${sfx}`} name="fee" label={t("monthlyFee")} inputMode="decimal" defaultValue={k?.monthly_fee ? (k.monthly_fee / 100).toFixed(0) : ""} />
        <TextField id={`notice${sfx}`} name="notice" type="number" min={0} max={180} label={t("noticeDays")} defaultValue={k?.renewal_notice_days ?? 30} />
      </div>
      <TextArea id={`terms${sfx}`} name="terms" label={t("terms")} defaultValue={k?.terms} required minLength={10} maxLength={20000} rows={8} />
      <label className="flex items-center gap-2"><input type="checkbox" name="auto_renew" defaultChecked={k?.auto_renew} className="size-4 accent-tunnel" />{t("autoRenewLabel")}</label>
    </>
  );
}

export default async function ClientContracts({ params }: { params: Promise<{ locale: Locale; org: string; id: string }> }) {
  const { locale, org, id } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("cc");
  const format = await getFormatter();
  if (!(await hasClientCenter())) notFound();
  if (!can("clients.view")) return <Notice tone="warn">{t("noAccess")}</Notice>;
  const c = await loadClient(ws.id, id);
  const supabase = await createClient();
  const [ks, brands] = await Promise.all([
    supabase.from("contracts").select("id,title,terms,status,starts_on,ends_on,monthly_fee,auto_renew,renewal_notice_days,brand_id,sent_at,signed_at,signed_name,terms_hash,renewed_from,signed_meta")
      .eq("contact_id", c.id).order("starts_on", { ascending: false }),
    supabase.from("client_brands").select("id,name").eq("contact_id", c.id).order("name"),
  ]);
  const rows = (ks.data ?? []) as K[];
  const today = israelToday();
  const manage = can("clients.manage");
  const day = (d: string) => format.dateTime(new Date(d), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const when = (d: string) => format.dateTime(new Date(d), { dateStyle: "medium", timeStyle: "short" });
  const money = (a: number) => shekelFmt(a, locale);
  const renewedIds = new Set(rows.map((r) => r.renewed_from).filter(Boolean));
  const tt = (k: string) => t(k);
  return (
    <div className="mx-auto max-w-5xl">
      <ClientHeader slug={ws.slug} c={c} active="contracts" />
      <p className="mt-6 max-w-[70ch] text-sm text-ink-soft">{t("signLegal")}</p>
      {rows.length === 0 ? <p className="mt-6 text-ink-soft">{t("noContracts")}</p> : (
        <ul className="mt-6 grid gap-4" data-testid="client-contracts">
          {rows.map((k) => (
            <li key={k.id} id={`k-${k.id}`} className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line" data-contract={k.title} data-status={k.status}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-xl font-extrabold">{k.title}</h2>
                  <p className="text-sm text-ink-soft">{day(k.starts_on)}{k.ends_on ? ` – ${day(k.ends_on)}` : ` · ${t("openEnded")}`}{k.monthly_fee ? ` · ${t("perMonth", { amount: money(k.monthly_fee) })}` : ""}{k.auto_renew ? ` · ${t("autoRenew")}` : ""}</p>
                </div>
                <span className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${CONTRACT_TONE[k.status]}`}>{t(`ks_${k.status}`)}</span>
              </div>
              {k.status === "signed" && k.signed_at && (
                <p className="mt-3 rounded-[12px] bg-ok/8 p-3 text-sm" data-testid="signed-by">
                  {t("signedBy", { name: k.signed_name ?? "", date: when(k.signed_at) })} · {t(k.signed_meta?.via === "portal" ? "viaPortal" : "viaLink")}
                  <span className="block text-xs text-ink-soft" dir="ltr">{t("fingerprint")}: {k.terms_hash?.slice(0, 16)}…</span>
                </p>
              )}
              {k.status === "declined" && <p className="mt-3 text-sm text-bad">{t("declinedBy", { name: k.signed_name ?? "" })}</p>}
              {k.status === "sent" && k.sent_at && <p className="mt-3 text-sm text-ink-soft">{t("sentOn", { date: when(k.sent_at) })}</p>}
              <details className="mt-3"><summary className="cursor-pointer text-sm font-semibold">{t("showTerms")}</summary><p className="mt-2 whitespace-pre-line text-sm" dir="auto">{k.terms}</p></details>
              {manage && (
                <div className="mt-4 flex flex-wrap items-start gap-3">
                  {(k.status === "draft" || k.status === "sent") && (
                    <CCForm action={sendContract} submit={k.status === "sent" ? t("newLink") : t("sendForSigning")} size="sm" className="grid gap-2" testId={`send-${k.id}`}>
                      <input type="hidden" name="id" value={k.id} />
                    </CCForm>
                  )}
                  {k.status === "signed" && !renewedIds.has(k.id) && (
                    <CCForm action={renewContract} submit={t("renew")} size="sm" variant="quiet" className="flex items-center gap-2"><input type="hidden" name="id" value={k.id} /></CCForm>
                  )}
                  {["draft", "sent", "signed"].includes(k.status) && (
                    <CCForm action={cancelContract} submit={t("cancelContract")} size="sm" variant="ghost" className="flex items-center gap-2"><input type="hidden" name="id" value={k.id} /></CCForm>
                  )}
                </div>
              )}
              {manage && (k.status === "draft" || k.status === "sent") && (
                <details className="mt-4 rounded-[16px] bg-paper p-4 ring-1 ring-line">
                  <summary className="cursor-pointer font-semibold">{t("editContract")}</summary>
                  {k.status === "sent" && <p className="mt-2 text-sm text-ink-soft">{t("editVoids")}</p>}
                  <CCForm action={saveContract} submit={t("saveContract")} className="mt-3 grid gap-3">
                    <input type="hidden" name="id" value={k.id} /><input type="hidden" name="org" value={ws.id} /><input type="hidden" name="contact" value={c.id} />
                    <ContractFields t={tt} brands={brands.data ?? []} k={k} today={today} />
                  </CCForm>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
      {manage && (
        <section className="mt-12" aria-labelledby="nk">
          <h2 id="nk" className="text-2xl font-extrabold">{t("newContract")}</h2>
          <CCForm action={saveContract} submit={t("saveContract")} className="mt-4 grid gap-3" testId="contract-form" reset>
            <input type="hidden" name="org" value={ws.id} /><input type="hidden" name="contact" value={c.id} />
            <ContractFields t={tt} brands={brands.data ?? []} today={today} />
          </CCForm>
        </section>
      )}
    </div>
  );
}
