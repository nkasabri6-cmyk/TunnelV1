"use client";
import { useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { bulkOfferings, duplicateOffering, type BulkState } from "@/lib/actions/catalog";
import { StatusPill } from "@/components/ui/notice";

type Item = { id: string; title: string; status: "draft" | "published" | "archived"; price: string | null; quote: boolean };
const field = "h-11 rounded-[12px] border border-line bg-paper px-3";

/** The catalog list: search, select several, change them together, or copy one as a new draft. */
export function CatalogTable({ items, orgId, orgSlug, reorder = false }: { items: Item[]; orgId: string; orgSlug: string; reorder?: boolean }) {
  const t = useTranslations("catalogTools");
  const tc = useTranslations("catalog");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"" | Item["status"]>("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [op, setOp] = useState<"status" | "lead" | "shipping" | "price" | "reorder">("status");
  const [val, setVal] = useState("published");
  const [res, setRes] = useState<BulkState>(null);
  const [pending, start] = useTransition();
  const shown = useMemo(() => items.filter((i) => (!status || i.status === status) && i.title.toLowerCase().includes(q.trim().toLowerCase())), [items, q, status]);
  const all = shown.length > 0 && shown.every((i) => picked.has(i.id));
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  function apply() {
    const ids = [...picked]; const n = Number(val);
    const o = op === "status" ? { kind: "status" as const, status: val as Item["status"] }
      : op === "lead" ? { kind: "lead" as const, days: n }
      : op === "shipping" ? { kind: "shipping" as const, agorot: Math.round(n * 100) }
      : op === "reorder" ? { kind: "reorder" as const, days: val.trim() === "" ? null : n } : { kind: "price" as const, pct: n };
    start(async () => setRes(await bulkOfferings({ orgId, ids, op: o })));
  }
  const valid = op === "status" ? true : op === "lead" ? Number.isInteger(Number(val)) && Number(val) >= 1 && Number(val) <= 365
    : op === "shipping" ? val !== "" && Number(val) >= 0
    : op === "reorder" ? val.trim() === "" || (Number.isInteger(Number(val)) && Number(val) >= 14 && Number(val) <= 730) : val !== "" && Number(val) !== 0 && Number(val) >= -90 && Number(val) <= 300;

  return (
    <div className="mt-10 grid gap-4" data-testid="catalog-table">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] [&>*]:min-w-0">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} className={field} data-testid="catalog-search" />
        <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label={t("filterStatus")} className={field}>
          <option value="">{t("allStatuses")}</option>
          {(["published", "draft", "archived"] as const).map((s) => <option key={s} value={s}>{tc(`status_${s}`)}</option>)}
        </select>
      </div>

      {picked.size > 0 && (
        <div className="sticky top-2 z-10 grid gap-3 rounded-[20px] bg-[#351E28] p-4 text-[#D7EFFF] shadow-lg" data-testid="bulk-bar">
          <p className="font-bold">{t("selected", { n: picked.size })}</p>
          <div className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1 text-sm">{t("change")}
              <select value={op} onChange={(e) => { const v = e.target.value as typeof op; setOp(v); setVal(v === "status" ? "published" : ""); setRes(null); }} className={`${field} text-ink`} data-testid="bulk-op">
                <option value="status">{t("op_status")}</option><option value="price">{t("op_price")}</option>
                <option value="lead">{t("op_lead")}</option><option value="shipping">{t("op_shipping")}</option>
                {reorder && <option value="reorder">{t("op_reorder")}</option>}
              </select>
            </label>
            {op === "status" ? (
              <label className="grid gap-1 text-sm">{t("to")}
                <select value={val} onChange={(e) => setVal(e.target.value)} className={`${field} text-ink`} data-testid="bulk-val">
                  {(["published", "draft", "archived"] as const).map((s) => <option key={s} value={s}>{tc(`status_${s}`)}</option>)}
                </select>
              </label>
            ) : (
              <label className="grid gap-1 text-sm">{t(`val_${op}`)}
                <input value={val} onChange={(e) => setVal(e.target.value)} inputMode="decimal" dir="ltr" className={`${field} w-32 text-ink`} data-testid="bulk-val" />
              </label>
            )}
            <button type="button" disabled={pending || !valid} aria-busy={pending} onClick={apply} className="h-11 rounded-full bg-[#D7EFFF] px-5 font-bold text-[#351E28] disabled:opacity-50">{t("apply")}</button>
            <button type="button" onClick={() => { setPicked(new Set()); setRes(null); }} className="h-11 rounded-full px-4 font-semibold underline-offset-4 hover:underline">{t("clear")}</button>
          </div>
          {op === "price" && <p className="text-sm opacity-90">{t("priceHint")}</p>}
          {op === "reorder" && <p className="text-sm opacity-90">{t("reorderHint")}</p>}
        </div>
      )}
      {res && (
        <div role="status" className={`rounded-[16px] p-4 ${res.error || res.failed?.length ? "bg-wine-tint/50" : "bg-ok/10 text-ok"}`} data-testid="bulk-result">
          {res.error ? t("failed") : <p className="font-semibold">{t("done", { n: res.done ?? 0 })}</p>}
          {res.failed && res.failed.length > 0 && <ul className="mt-1 text-sm">{res.failed.map((f, i) => <li key={i}>{f.title}: {t.has(`e_${f.error}`) ? t(`e_${f.error}`) : tc.has(f.error) ? tc(f.error) : f.error}</li>)}</ul>}
        </div>
      )}

      {shown.length === 0 ? <p className="py-6 text-ink-soft" role="status">{t("noMatch")}</p> : (
        <ul className="divide-y divide-line border-y border-line">
          <li className="flex items-center gap-3 py-2 text-sm text-ink-soft">
            <input type="checkbox" checked={all} onChange={() => setPicked(all ? new Set() : new Set(shown.map((i) => i.id)))} aria-label={t("selectAll")} className="size-5" data-testid="select-all" />
            {t("count", { n: shown.length })}
          </li>
          {shown.map((i) => (
            <li key={i.id} className="flex items-center gap-3 py-3" data-offering={i.title}>
              <input type="checkbox" checked={picked.has(i.id)} onChange={() => toggle(i.id)} aria-label={t("select", { title: i.title })} className="size-5 shrink-0" />
              <Link href={`/app/${orgSlug}/catalog/${i.id}`} className="grid min-w-0 flex-1 gap-1 hover:text-tunnel sm:flex sm:items-center sm:justify-between">
                <span className="truncate text-lg font-bold">{i.title}</span>
                <span className="flex flex-wrap items-center gap-3 text-sm">
                  {i.price && <span className="text-ink-soft">{tc("from")} <span dir="ltr">{i.price}</span></span>}
                  <StatusPill status={i.status === "published" ? "approved" : i.status === "archived" ? "rejected" : "pending"}>{tc(`status_${i.status}`)}</StatusPill>
                </span>
              </Link>
              <form action={duplicateOffering} className="shrink-0">
                <input type="hidden" name="id" value={i.id} /><input type="hidden" name="org_slug" value={orgSlug} />
                <button className="h-10 rounded-full px-3 text-sm font-semibold ring-1 ring-line hover:ring-ink" aria-label={t("duplicateOf", { title: i.title })}>{t("duplicate")}</button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
