import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { OutdoorTabs } from "@/components/outdoor/vendor-tabs";
import { ActionForm } from "@/components/outdoor/action-form";
import { F } from "@/components/outdoor/fields";
import { SubmitButton } from "@/components/ui/submit-button";
import { markRent, saveContract, saveLandowner, savePermit } from "@/lib/actions/outdoor";
import { hasOutdoor } from "@/lib/data/features";
import { addDays, isoDay } from "@/lib/domain/outdoor";
import { shekel } from "@/lib/domain/pricing";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const TABS = ["payments", "contracts", "permits", "owners"] as const;

/** Landowners, lease contracts, permits and the rent schedule (records of payments made outside TUNNEL). */
export default async function Landowners({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ t?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!can("catalog.manage") || !(await hasOutdoor())) notFound();
  const t = await getTranslations("outdoorBiz");
  const format = await getFormatter();
  const tab = (TABS as readonly string[]).includes((await searchParams).t ?? "") ? (await searchParams).t! : "payments";
  const supabase = await createClient();
  const today = isoDay(new Date());
  const [{ data: owners, error }, { data: contracts }, { data: permits }, { data: pays }, { data: sites }] = await Promise.all([
    supabase.from("outdoor_landowners").select("*").eq("org_id", ws.id).order("name"),
    supabase.from("outdoor_contracts").select("*, outdoor_landowners(name), outdoor_sites(code, city)").eq("org_id", ws.id).order("ends"),
    supabase.from("outdoor_permits").select("*, outdoor_sites(code, city)").eq("org_id", ws.id).order("expires"),
    supabase.from("outdoor_rent_payments").select("*, outdoor_contracts(number, outdoor_landowners(name), outdoor_sites(code))").eq("org_id", ws.id).neq("status", "cancelled").lte("due", addDays(today, 90)).order("due").limit(300),
    supabase.from("outdoor_sites").select("id, code, city").eq("org_id", ws.id).order("code").limit(5000),
  ]);
  if (error) notFound();
  const d = (x: string) => format.dateTime(new Date(`${x}T00:00:00Z`), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  type Pay = { id: string; due: string; amount: number; status: string; reference: string | null; outdoor_contracts: { number: string | null; outdoor_landowners: { name: string } | null; outdoor_sites: { code: string } | null } | null };
  const payRows = (pays ?? []) as unknown as Pay[];
  const overdue = payRows.filter((p) => p.status === "due" && p.due < today);
  const dueSoon = payRows.filter((p) => p.status === "due" && p.due >= today);
  const expiring = (permits ?? []).filter((p) => p.expires <= addDays(today, 60));
  const ending = (contracts ?? []).filter((c) => c.status === "active" && addDays(c.ends, -c.notice_days) <= today);
  const card = "rounded-[18px] bg-paper p-4 ring-1 ring-line";
  const siteOpts = (sites ?? []).map((s) => <option key={s.id} value={s.id}>{s.code} · {s.city}</option>);
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="mb-4 text-[clamp(1.8rem,4vw,2.4rem)] font-extrabold tracking-[-0.01em]">{t("tabLandowners")}</h1>
      <OutdoorTabs slug={ws.slug} active="/landowners" manage />
      <div className="mb-5 grid gap-3 sm:grid-cols-4">
        {[[t("kOverdue"), overdue.length, shekel(overdue.reduce((a, p) => a + p.amount, 0), locale)], [t("kDue90"), dueSoon.length, shekel(dueSoon.reduce((a, p) => a + p.amount, 0), locale)],
          [t("kPermitsExpiring"), expiring.length, t("within60")], [t("kNotice"), ending.length, t("noticeWindow")]].map(([k, v, sub]) => (
          <div key={String(k)} className={`${card} ${Number(v) > 0 && (k === t("kOverdue") || k === t("kPermitsExpiring")) ? "ring-wine/40" : ""}`}><p className="text-sm text-ink-soft">{k}</p><p className="mt-1 text-2xl font-extrabold">{v}</p><p className="text-sm text-ink-soft">{sub}</p></div>
        ))}
      </div>
      <nav className="mb-5 flex gap-2 overflow-x-auto">{TABS.map((k) => <Link key={k} href={`/app/${ws.slug}/outdoor/landowners?t=${k}`} aria-current={tab === k ? "page" : undefined}
        className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ring-1 ${tab === k ? "bg-ink text-paper ring-ink" : "ring-line hover:ring-ink"}`}>{t(`lo_${k}`)}</Link>)}</nav>

      {tab === "payments" && (
        <section>
          <p className="mb-3 text-sm text-ink-soft">{t("rentNote")}</p>
          {payRows.length === 0 ? <p className="rounded-[18px] bg-cream p-5 text-ink-soft">{t("noPayments")}</p> : (
            <ul className="grid gap-2" data-testid="rent-list">
              {payRows.map((p) => (
                <li key={p.id} className={`${card} flex flex-wrap items-center justify-between gap-3 ${p.status === "due" && p.due < today ? "ring-wine/50" : ""}`}>
                  <span><span className="font-semibold">{p.outdoor_contracts?.outdoor_landowners?.name}</span> · {p.outdoor_contracts?.outdoor_sites?.code}
                    <span className="block text-sm text-ink-soft">{d(p.due)}{p.status === "due" && p.due < today ? ` · ${t("overdue")}` : ""}{p.reference ? ` · ${p.reference}` : ""}</span></span>
                  <span className="flex items-center gap-2"><span className="font-bold">{shekel(p.amount, locale)}</span>
                    {p.status === "paid" ? <span className="rounded-full bg-ok/10 px-2.5 py-1 text-xs font-bold text-ok">{t("paid")}</span> : (
                      <form action={markRent} className="flex gap-2"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="status" value="paid" />
                        <input name="reference" placeholder={t("reference")} aria-label={t("reference")} maxLength={80} className="h-9 w-28 rounded-[10px] border border-line px-2 text-sm" />
                        <SubmitButton size="sm">{t("markPaid")}</SubmitButton></form>
                    )}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {tab === "contracts" && (
        <section className="grid gap-5">
          <ul className="grid gap-2">{(contracts ?? []).map((c) => (
            <li key={c.id} className={card}><p className="font-semibold">{c.outdoor_sites?.code} · {c.outdoor_landowners?.name}{c.number ? ` · ${c.number}` : ""}</p>
              <p className="text-sm text-ink-soft">{d(c.starts)} — {d(c.ends)} · {shekel(c.rent, locale)} / {t(`per_${c.period}`)}{c.share_bps ? ` · ${t("share", { n: c.share_bps / 100 })}` : ""} · {t("noticeDays", { n: c.notice_days })}{addDays(c.ends, -c.notice_days) <= today && c.status === "active" ? ` · ${t("noticeNow")}` : ""}</p></li>
          ))}</ul>
          <div className={card}><h2 className="mb-3 font-extrabold">{t("addContract")}</h2>
            {(owners ?? []).length === 0 ? <p className="text-ink-soft">{t("addOwnerFirst")}</p> : (
              <ActionForm action={saveContract} submit={t("addContract")} ok={t("contractSaved")} className="grid gap-3 sm:grid-cols-2" testId="contract-form">
                <input type="hidden" name="org" value={ws.id} />
                <F label={t("landowner")} name="landowner" required>{(owners ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</F>
                <F label={t("site")} name="site" required>{siteOpts}</F>
                <F label={t("contractNo")} name="number" />
                <F label={t("period")} name="period" defaultValue="monthly">{["monthly", "quarterly", "yearly"].map((k) => <option key={k} value={k}>{t(`per_${k}`)}</option>)}</F>
                <F label={t("from")} name="starts" type="date" required defaultValue={today} />
                <F label={t("to")} name="ends" type="date" required defaultValue={addDays(today, 364)} />
                <F label={t("rentAmount")} name="rent" type="number" required min={0} step="any" />
                <F label={t("sharePct")} name="share" type="number" min={0} max={100} step="0.5" defaultValue={0} />
                <F label={t("noticeLabel")} name="notice" type="number" min={0} max={365} defaultValue={90} />
                <label className="flex items-center gap-2 self-end pb-3 text-sm"><input type="checkbox" name="auto_renew" className="size-5" />{t("autoRenew")}</label>
                <F label={t("terms")} name="terms" type="textarea" wide />
              </ActionForm>
            )}
          </div>
        </section>
      )}

      {tab === "permits" && (
        <section className="grid gap-5">
          <ul className="grid gap-2">{(permits ?? []).map((p) => (
            <li key={p.id} className={`${card} ${p.expires <= addDays(today, 60) ? "ring-wine/50" : ""}`}><p className="font-semibold">{p.outdoor_sites?.code} · {p.authority}{p.number ? ` · ${p.number}` : ""}</p>
              <p className="text-sm text-ink-soft">{t(`pm_${p.status}`)} · {t("expires", { date: d(p.expires) })}{p.fee ? ` · ${shekel(p.fee, locale)}` : ""}</p></li>
          ))}</ul>
          <div className={card}><h2 className="mb-3 font-extrabold">{t("addPermit")}</h2>
            <ActionForm action={savePermit} submit={t("addPermit")} ok={t("permitSaved")} className="grid gap-3 sm:grid-cols-2" testId="permit-form">
              <input type="hidden" name="org" value={ws.id} />
              <F label={t("site")} name="site" required>{siteOpts}</F>
              <F label={t("authority")} name="authority" required />
              <F label={t("permitNo")} name="number" />
              <F label={t("permitStatus")} name="status" defaultValue="valid">{["pending", "valid", "renewal", "expired", "rejected"].map((k) => <option key={k} value={k}>{t(`pm_${k}`)}</option>)}</F>
              <F label={t("issued")} name="issued" type="date" />
              <F label={t("expiresLabel")} name="expires" type="date" required />
              <F label={t("fee")} name="fee" type="number" min={0} step="any" defaultValue={0} />
              <F label={t("f_notes")} name="notes" />
            </ActionForm>
          </div>
        </section>
      )}

      {tab === "owners" && (
        <section className="grid gap-5">
          <ul className="grid gap-2 sm:grid-cols-2">{(owners ?? []).map((o) => (
            <li key={o.id} className={card}><p className="font-semibold">{o.name}</p><p className="text-sm text-ink-soft">{t(`ok_${o.kind}`)}{o.contact_name ? ` · ${o.contact_name}` : ""}{o.phone ? ` · ${o.phone}` : ""}</p>
              {o.payment_note && <p className="text-sm">{o.payment_note}</p>}</li>
          ))}</ul>
          <div className={card}><h2 className="mb-3 font-extrabold">{t("addOwner")}</h2>
            <ActionForm action={saveLandowner} submit={t("addOwner")} ok={t("ownerSaved")} className="grid gap-3 sm:grid-cols-2" testId="owner-form">
              <input type="hidden" name="org" value={ws.id} />
              <F label={t("ownerName")} name="name" required />
              <F label={t("ownerKind")} name="kind" defaultValue="private">{["private", "company", "municipality", "public_body"].map((k) => <option key={k} value={k}>{t(`ok_${k}`)}</option>)}</F>
              <F label={t("contactName")} name="contact_name" />
              <F label={t("phone")} name="phone" type="tel" />
              <F label={t("email")} name="email" type="email" />
              <F label={t("taxId")} name="tax_id" />
              <F label={t("paymentNote")} name="payment_note" hint={t("paymentNoteHint")} wide />
            </ActionForm>
          </div>
        </section>
      )}
    </div>
  );
}
