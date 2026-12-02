"use client";
import { useActionState, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { addBookings, bulkUpdate, type SiteState } from "@/lib/actions/outdoor";
import { addDays, isoDay, typeName, type SiteType } from "@/lib/domain/outdoor";
import { shekel } from "@/lib/domain/pricing";
import { Notice } from "@/components/ui/notice";
import { SubmitButton } from "@/components/ui/submit-button";

export type InvRow = { id: string; code: string; name: string; type_key: string; city: string; address: string | null; price_week: number; status: string; listed: boolean; slots: number; images: string[]; today?: "free" | "part" | "busy" };

/** Inventory table: filter, select many, change prices / visibility / status, or block dates for all of them. */
export function InventoryTable({ rows, slug, manage, types }: { rows: InvRow[]; slug: string; manage: boolean; types: SiteType[] }) {
  const t = useTranslations("outdoorBiz");
  const to = useTranslations("outdoor");
  const te = useTranslations("errors");
  const locale = useLocale();
  const [q, setQ] = useState("");
  const [city, setCity] = useState("");
  const [status, setStatus] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [bulk, bulkAction] = useActionState<SiteState, FormData>(bulkUpdate, null);
  const [book, bookAction] = useActionState<SiteState, FormData>(addBookings, null);
  const [action, setAction] = useState("percent");
  const [limit, setLimit] = useState(100);
  const typeMap = new Map(types.map((x) => [x.key, x]));
  const cities = useMemo(() => [...new Set(rows.map((r) => r.city))].sort(), [rows]);
  const shown = rows.filter((r) => (!city || r.city === city) && (!status || (status === "hidden" ? !r.listed : r.status === status))
    && (!q || `${r.code} ${r.name} ${r.address ?? ""}`.toLowerCase().includes(q.toLowerCase())));
  const all = shown.length > 0 && shown.every((r) => sel.has(r.id));
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const control = "h-10 rounded-full bg-paper px-3.5 text-sm ring-1 ring-line";
  const today = isoDay(new Date());
  const hidden = [...sel].map((id) => <input key={id} type="hidden" name="sites" value={id} />);
  const taken = (book?.result?.taken as string[] | undefined) ?? [];

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("searchSites")} aria-label={t("searchSites")} className={`${control} w-56`} />
        <select value={city} onChange={(e) => setCity(e.target.value)} aria-label={to("city")} className={control}><option value="">{to("allCities")}</option>{cities.map((c) => <option key={c}>{c}</option>)}</select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label={t("status")} className={control}>
          <option value="">{t("allStatuses")}</option>{["active", "draft", "maintenance", "retired", "hidden"].map((s) => <option key={s} value={s}>{t(`st_${s}`)}</option>)}
        </select>
        <a href={`/${locale}/app/${slug}/outdoor/export`} className="ms-auto text-sm font-semibold text-tunnel underline-offset-4 hover:underline">{t("exportCsv")}</a>
      </div>

      {manage && sel.size > 0 && (
        <div className="grid gap-3 rounded-[18px] bg-cream p-4" data-testid="bulk-bar">
          <p className="font-bold">{t("selected", { n: sel.size })} <button type="button" onClick={() => setSel(new Set())} className="ms-2 text-sm font-semibold text-ink-soft underline">{t("clearSel")}</button></p>
          {bulk?.error && <Notice tone="bad">{te.has(bulk.error) ? te(bulk.error) : t(bulk.error)}</Notice>}
          {bulk?.ok && <Notice tone="ok">{t("bulkDone", { n: Number(bulk.result?.n ?? 0) })}</Notice>}
          <form action={bulkAction} className="flex flex-wrap items-end gap-2">
            {hidden}
            <label className="grid gap-1 text-xs font-semibold">{t("bulkAction")}
              <select name="action" value={action} onChange={(e) => setAction(e.target.value)} className={control}>
                {["percent", "set_week", "list", "unlist", "activate", "draft", "maintenance"].map((a) => <option key={a} value={a}>{t(`bulk_${a}`)}</option>)}
              </select></label>
            {(action === "percent" || action === "set_week") && (
              <label className="grid gap-1 text-xs font-semibold">{action === "percent" ? t("percent") : t("newWeekPrice")}
                <input name="value" type="number" step={action === "percent" ? 1 : 50} required className={`${control} w-32`} /></label>
            )}
            <SubmitButton variant="quiet">{t("apply")}</SubmitButton>
          </form>
          <form action={bookAction} className="flex flex-wrap items-end gap-2 border-t border-line pt-3">
            {hidden}
            <label className="grid gap-1 text-xs font-semibold">{t("bookingKind")}
              <select name="kind" className={control}>{["manual", "hold", "block", "maintenance"].map((k) => <option key={k} value={k}>{t(`kind_${k}`)}</option>)}</select></label>
            <label className="grid gap-1 text-xs font-semibold">{to("from")}<input name="starts" type="date" required min={today} defaultValue={addDays(today, 7)} className={control} /></label>
            <label className="grid gap-1 text-xs font-semibold">{to("to")}<input name="ends" type="date" required min={today} defaultValue={addDays(today, 20)} className={control} /></label>
            <label className="grid gap-1 text-xs font-semibold">{t("client")}<input name="client" maxLength={120} className={`${control} w-44`} /></label>
            <SubmitButton variant="quiet">{t("addBooking")}</SubmitButton>
          </form>
          {book?.error && <Notice tone="bad">{te.has(book.error) ? te(book.error) : t(book.error)}</Notice>}
          {book?.ok && <Notice tone={taken.length ? "warn" : "ok"}>{t("bookingsAdded", { n: Number(book.result?.added ?? 0) })}{taken.length ? ` ${t("takenList", { codes: taken.join(", ") })}` : ""}</Notice>}
        </div>
      )}

      <div className="overflow-x-auto rounded-[18px] ring-1 ring-line">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-mist text-start text-ink-soft">
            <tr>
              {manage && <th className="w-10 p-3"><input type="checkbox" aria-label={t("selectAll")} checked={all} onChange={() => setSel(all ? new Set() : new Set(shown.map((r) => r.id)))} className="size-4" /></th>}
              {[t("code"), t("site"), to("type"), to("city"), to("priceWeek"), t("today"), t("status")].map((h) => <th key={h} className="p-3 text-start font-semibold">{h}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {shown.slice(0, limit).map((r) => (
              <tr key={r.id} className={sel.has(r.id) ? "bg-tunnel-tint/50" : ""}>
                {manage && <td className="p-3"><input type="checkbox" aria-label={r.code} checked={sel.has(r.id)} onChange={() => toggle(r.id)} className="size-4" /></td>}
                <td className="p-3 font-mono text-xs">{r.code}</td>
                <td className="p-3"><Link href={`/app/${slug}/outdoor/${r.id}`} className="font-semibold hover:underline">{r.address ?? r.name}</Link></td>
                <td className="p-3">{typeName(typeMap.get(r.type_key), locale)}{r.slots > 1 ? ` · ${r.slots}` : ""}</td>
                <td className="p-3">{r.city}</td>
                <td className="p-3">{shekel(r.price_week, locale)}</td>
                <td className="p-3"><span className={`rounded-full px-2 py-0.5 text-xs font-bold ${r.today === "busy" ? "bg-ink text-paper" : r.today === "part" ? "bg-cream" : "bg-tunnel-tint text-tunnel"}`}>{t(`today_${r.today ?? "free"}`)}</span></td>
                <td className="p-3">{t(`st_${r.status}`)}{!r.listed && <span className="ms-1 text-ink-soft">· {t("st_hidden")}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shown.length > limit && <button type="button" onClick={() => setLimit((n) => n + 200)} className="justify-self-center rounded-full px-5 py-2.5 text-sm font-semibold ring-1 ring-line hover:ring-ink">{t("showMoreRows", { n: shown.length - limit })}</button>}
    </div>
  );
}
