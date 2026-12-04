import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { CCForm } from "@/components/client-center/cc-form";
import { ClientHeader, loadClient } from "@/components/client-center/header";
import { SelectField, TextField } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { addUsage, deleteUsage, planCharge, savePlan, togglePlan } from "@/lib/actions/client-center";
import type { PlanItem, UsageRow } from "@/lib/client-center";
import { hasClientCenter } from "@/lib/data/features";
import { israelToday } from "@/lib/domain/dates";
import { shekelFmt } from "@/lib/domain/documents";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Plan = { id: string; title: string; monthly_fee: number; items: PlanItem[]; starts_on: string; active: boolean; recurring_id: string | null; client_brands: { name: string } | null; contracts: { title: string } | null };
type Use = { id: string; plan_id: string; item_key: string; qty: number; status: string; note: string | null; approved_by_name: string | null; created_at: string };
const shift = (m: string, by: number) => { const [y, mo] = m.split("-").map(Number); return new Date(Date.UTC(y, mo - 1 + by, 1)).toISOString().slice(0, 7); };

export default async function ClientPlans({ params, searchParams }: { params: Promise<{ locale: Locale; org: string; id: string }>; searchParams: Promise<{ m?: string }> }) {
  const { locale, org, id } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("cc");
  const format = await getFormatter();
  if (!(await hasClientCenter())) notFound();
  if (!can("clients.view") && !can("projects.view")) return <Notice tone="warn">{t("noAccess")}</Notice>;
  const c = await loadClient(ws.id, id);
  const q = (await searchParams).m;
  const month = q && /^\d{4}-(0[1-9]|1[0-2])$/.test(q) ? q : israelToday().slice(0, 7);
  const supabase = await createClient();
  const [plans, brands, contracts] = await Promise.all([
    supabase.from("service_plans").select("id,title,monthly_fee,items,starts_on,active,recurring_id,client_brands(name),contracts(title)").eq("contact_id", c.id).order("active", { ascending: false }).order("created_at"),
    supabase.from("client_brands").select("id,name").eq("contact_id", c.id),
    supabase.from("contracts").select("id,title").eq("contact_id", c.id).in("status", ["signed", "sent", "draft"]),
  ]);
  const list = (plans.data ?? []) as unknown as Plan[];
  const [summaries, usage] = await Promise.all([
    Promise.all(list.map(async (p) => ({ id: p.id, rows: ((await supabase.rpc("plan_usage_summary", { p_plan: p.id, p_month: `${month}-01` })).data ?? []) as UsageRow[] }))),
    list.length ? supabase.from("plan_usage").select("id,plan_id,item_key,qty,status,note,approved_by_name,created_at").in("plan_id", list.map((p) => p.id)).eq("month", `${month}-01`).order("created_at") : Promise.resolve({ data: [] }),
  ]);
  const uses = (usage.data ?? []) as Use[];
  const manage = can("clients.manage") || can("projects.manage");
  const money = (a: number) => shekelFmt(a, locale);
  const label = format.dateTime(new Date(`${month}-01T00:00:00Z`), { month: "long", year: "numeric", timeZone: "UTC" });
  const base = `/app/${ws.slug}/clients/${c.id}/plans`;
  const finance = can("finance.manage");
  return (
    <div className="mx-auto max-w-6xl">
      <ClientHeader slug={ws.slug} c={c} active="plans" />
      <p className="mt-6 max-w-[70ch] text-ink-soft">{t("plansIntro")}</p>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Link href={`${base}?m=${shift(month, -1)}`} className="inline-flex h-9 items-center rounded-full px-3 ring-1 ring-line hover:bg-ink/5" aria-label={t("prevMonth")}>‹</Link>
        <h2 className="text-2xl font-extrabold">{label}</h2>
        <Link href={`${base}?m=${shift(month, 1)}`} className="inline-flex h-9 items-center rounded-full px-3 ring-1 ring-line hover:bg-ink/5" aria-label={t("nextMonth")}>›</Link>
      </div>
      {list.length === 0 && <p className="mt-6 text-ink-soft">{t("noPlans")}</p>}
      <div className="mt-6 grid gap-6 [&>*]:min-w-0">
        {list.map((p) => {
          const rows = summaries.find((s) => s.id === p.id)?.rows ?? [];
          const mine = uses.filter((u) => u.plan_id === p.id);
          return (
            <section key={p.id} className={`rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line ${p.active ? "" : "opacity-70"}`} data-plan={p.title}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-xl font-extrabold">{p.title}</h3>
                  <p className="text-sm text-ink-soft">{[p.monthly_fee ? t("perMonth", { amount: money(p.monthly_fee) }) : null, p.client_brands?.name, p.contracts?.title, p.active ? null : t("paused")].filter(Boolean).join(" · ")}</p>
                  {p.recurring_id && <p className="mt-1 text-sm font-semibold text-ok">{t("billedMonthly")}</p>}
                </div>
                {manage && (
                  <div className="flex flex-wrap gap-2">
                    {finance && !p.recurring_id && p.monthly_fee > 0 && (
                      <CCForm action={planCharge} submit={t("billMonthly")} size="sm" variant="quiet" className="flex items-center gap-2" testId={`charge-${p.id}`}><input type="hidden" name="id" value={p.id} /></CCForm>
                    )}
                    <CCForm action={togglePlan} submit={p.active ? t("pause") : t("resume")} size="sm" variant="ghost" className="flex items-center gap-2">
                      <input type="hidden" name="id" value={p.id} /><input type="hidden" name="active" value={String(!p.active)} />
                    </CCForm>
                  </div>
                )}
              </div>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[34rem] text-sm tabular-nums" data-testid={`usage-${p.id}`}>
                  <thead className="border-b border-line text-ink-soft">
                    <tr><th className="py-2 text-start font-medium">{t("item")}</th>{["included", "u_done", "u_approved", "u_pending", "remaining", "overage"].map((h) => <th key={h} className="py-2 text-end font-medium">{t(h)}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {rows.map((r) => (
                      <tr key={r.item_key} data-item={r.label} data-remaining={r.remaining} data-overage={r.overage}>
                        <td className="py-2.5 font-semibold">{r.label}</td><td className="py-2.5 text-end">{Number(r.included)}</td><td className="py-2.5 text-end">{Number(r.done)}</td>
                        <td className="py-2.5 text-end text-ok">{Number(r.approved)}</td><td className="py-2.5 text-end">{Number(r.pending)}</td>
                        <td className="py-2.5 text-end">{Number(r.remaining)}</td><td className={`py-2.5 text-end ${Number(r.overage) ? "font-bold text-bad" : ""}`}>{Number(r.overage)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {mine.length > 0 && (
                <ul className="mt-4 divide-y divide-line border-y border-line text-sm">
                  {mine.map((u) => (
                    <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span>{p.items.find((i) => i.key === u.item_key)?.label} × {Number(u.qty)}{u.note ? ` · ${u.note}` : ""}</span>
                      <span className="flex items-center gap-2">
                        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${u.status === "approved" ? "bg-ok/10 text-ok" : u.status === "pending" ? "bg-sky text-tunnel" : "bg-ink/5"}`}>
                          {u.status === "approved" ? t("approvedBy", { name: u.approved_by_name ?? "" }) : t(`u_${u.status}`)}
                        </span>
                        {manage && u.status !== "approved" && <CCForm action={deleteUsage} submit={t("remove")} size="sm" variant="ghost" className="flex items-center"><input type="hidden" name="id" value={u.id} /></CCForm>}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {manage && p.active && (
                <CCForm action={addUsage} submit={t("logWork")} size="sm" className="mt-4 grid gap-3 sm:grid-cols-[1fr_6rem_10rem_1fr_auto] sm:items-end [&>*]:min-w-0" testId={`usage-form-${p.id}`} reset>
                  <input type="hidden" name="org" value={ws.id} /><input type="hidden" name="plan" value={p.id} /><input type="hidden" name="month" value={month} />
                  <SelectField id={`item-${p.id}`} name="item" label={t("item")}>{p.items.map((i) => <option key={i.key} value={i.key}>{i.label}</option>)}</SelectField>
                  <TextField id={`qty-${p.id}`} name="qty" type="number" min={0.25} step={0.25} defaultValue={1} label={t("qty")} />
                  <SelectField id={`status-${p.id}`} name="status" label={t("status")} defaultValue="done"><option value="done">{t("u_done")}</option><option value="pending">{t("u_pending")}</option></SelectField>
                  <TextField id={`note-${p.id}`} name="note" label={t("note")} maxLength={300} />
                </CCForm>
              )}
            </section>
          );
        })}
      </div>
      {can("clients.manage") && (
        <section className="mt-12 max-w-3xl" aria-labelledby="np">
          <h2 id="np" className="text-2xl font-extrabold">{t("newPlan")}</h2>
          <CCForm action={savePlan} submit={t("savePlan")} className="mt-4 grid gap-3" testId="plan-form" reset>
            <input type="hidden" name="org" value={ws.id} /><input type="hidden" name="contact" value={c.id} />
            <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
              <TextField name="title" label={t("planTitle")} required minLength={2} maxLength={120} />
              <TextField name="fee" label={t("monthlyFee")} inputMode="decimal" />
              <TextField name="starts" type="date" label={t("startsOn")} defaultValue={`${month}-01`} required />
              <SelectField name="brand" label={t("brand")} defaultValue=""><option value="">—</option>{(brands.data ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</SelectField>
              <SelectField name="contract" label={t("contract")} defaultValue=""><option value="">—</option>{(contracts.data ?? []).map((k) => <option key={k.id} value={k.id}>{k.title}</option>)}</SelectField>
            </div>
            <fieldset className="grid gap-2">
              <legend className="font-semibold">{t("planItems")}</legend>
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="grid grid-cols-[1fr_6rem] gap-2">
                  <input name="item_label" aria-label={t("itemLabel", { n: i + 1 })} placeholder={i === 0 ? t("itemExample") : ""} className="h-10 min-w-0 rounded-[var(--radius-field)] border border-line bg-sheet px-3" maxLength={80} />
                  <input name="item_qty" type="number" min={0} step={0.5} aria-label={t("itemQty", { n: i + 1 })} className="h-10 min-w-0 rounded-[var(--radius-field)] border border-line bg-sheet px-3" />
                </div>
              ))}
            </fieldset>
          </CCForm>
        </section>
      )}
    </div>
  );
}
