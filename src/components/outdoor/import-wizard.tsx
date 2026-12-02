"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { importSites, type SiteState } from "@/lib/actions/outdoor";
import { IMPORT_COLUMNS, checkImport, csvCell, parseCsv, type CheckedRow, type ImportKey } from "@/lib/domain/outdoor";
import { Notice } from "@/components/ui/notice";

const TEMPLATE = [
  ["code", "name", "type", "city", "address", "lat", "lng", "facing", "width_cm", "height_cm", "lit", "slots", "price_week", "price_month", "min_days", "print_fee", "install_fee", "status", "listed", "monthly_cost", "landowner"],
  ["HFA-101", "Port road, Haifa", "billboard", "חיפה", "דרך העצמאות 40", "32.8191", "34.9983", "לתנועה הנכנסת", "600", "300", "yes", "1", "3200", "11500", "14", "800", "1800", "active", "yes", "1500", "בעל השטח"],
];

/** Excel / CSV import: map columns automatically, preview, see every problem before saving, then add or update in one go. */
export function ImportWizard({ orgId, typeKeys }: { orgId: string; typeKeys: string[] }) {
  const t = useTranslations("outdoorBiz");
  const [file, setFile] = useState("");
  const [check, setCheck] = useState<{ columns: (ImportKey | null)[]; rows: CheckedRow[]; missing: ImportKey[]; head: string[] } | null>(null);
  const [res, setRes] = useState<SiteState>(null);
  const [readErr, setReadErr] = useState(false);
  const [pending, start] = useTransition();

  async function read(f: File | undefined) {
    if (!f) return;
    setRes(null); setReadErr(false); setFile(f.name);
    try {
      let grid: (string | number | boolean | null)[][];
      if (/\.xlsx$/i.test(f.name)) {
        const { default: readXlsx } = await import("read-excel-file");
        grid = (await readXlsx(f)) as unknown as (string | number | boolean | null)[][];
      } else grid = parseCsv(await f.text());
      const r = checkImport(grid, typeKeys);
      setCheck({ ...r, head: (grid[0] ?? []).map((h) => String(h ?? "")) });
    } catch { setReadErr(true); setCheck(null); }
  }
  const good = check?.rows.filter((r) => r.errors.length === 0) ?? [];
  const bad = check?.rows.filter((r) => r.errors.length > 0) ?? [];
  const template = "data:text/csv;charset=utf-8," + encodeURIComponent("﻿" + TEMPLATE.map((r) => r.map(csvCell).join(",")).join("\r\n"));
  const dbErrors = (res?.result?.errors as { row: number; code: string; error: string }[] | undefined) ?? [];

  return (
    <div className="grid gap-6">
      <section className="grid gap-3 rounded-[20px] bg-paper p-5 ring-1 ring-line">
        <h2 className="text-lg font-extrabold">{t("importStep1")}</h2>
        <p className="text-ink-soft">{t("importHelp")}</p>
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex h-12 cursor-pointer items-center rounded-full bg-tunnel px-6 font-semibold text-paper hover:bg-tunnel-deep">
            {t("chooseFile")}
            <input type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" onChange={(e) => read(e.target.files?.[0])} data-testid="import-file" />
          </label>
          <a href={template} download="tunnel-outdoor-template.csv" className="font-semibold text-tunnel underline-offset-4 hover:underline">{t("downloadTemplate")}</a>
          {file && <span className="text-sm text-ink-soft" dir="ltr">{file}</span>}
        </div>
        <details className="text-sm text-ink-soft"><summary className="cursor-pointer font-semibold">{t("columnsHelp")}</summary>
          <p className="mt-2">{IMPORT_COLUMNS.map((c) => `${c.key}${c.req ? "*" : ""}`).join(" · ")}</p><p className="mt-1">{t("columnsNote")}</p></details>
        {readErr && <Notice tone="bad">{t("readError")}</Notice>}
      </section>

      {check && (
        <section className="grid gap-3 rounded-[20px] bg-paper p-5 ring-1 ring-line" data-testid="import-preview">
          <h2 className="text-lg font-extrabold">{t("importStep2")}</h2>
          {check.missing.length > 0 && <Notice tone="bad">{t("missingCols", { cols: check.missing.join(", ") })}</Notice>}
          <p className="text-sm">{t("mapped")} {check.head.map((h, i) => <span key={i} className={`me-1.5 inline-block rounded-full px-2 py-0.5 text-xs ${check.columns[i] ? "bg-tunnel-tint text-tunnel" : "bg-mist text-ink-soft line-through"}`}>{h || "—"}{check.columns[i] && check.columns[i] !== h ? ` → ${check.columns[i]}` : ""}</span>)}</p>
          <p className="font-semibold">{t("readyRows", { good: good.length, bad: bad.length })}</p>
          {bad.length > 0 && (
            <ul className="max-h-56 overflow-y-auto rounded-[12px] bg-wine-tint/40 p-3 text-sm">
              {bad.slice(0, 200).map((r) => <li key={r.line}>{t("rowLine", { n: r.line })} {String(r.row.code ?? "")}: {r.errors.map((e) => t.has(`ie_${e}`) ? t(`ie_${e}`) : e).join(", ")}</li>)}
            </ul>
          )}
          <div className="overflow-x-auto rounded-[12px] ring-1 ring-line">
            <table className="w-full min-w-[640px] text-xs"><thead className="bg-mist"><tr>{["code", "name", "type", "city", "price_week", "status"].map((h) => <th key={h} className="p-2 text-start">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">{check.rows.slice(0, 30).map((r) => (
                <tr key={r.line} className={r.errors.length ? "bg-wine-tint/40" : ""}>{["code", "name", "type", "city", "price_week", "status"].map((k) => <td key={k} className="p-2">{k === "price_week" && r.row.price_week ? `₪${Number(r.row.price_week) / 100}` : String(r.row[k as ImportKey] ?? "")}</td>)}</tr>
              ))}</tbody></table>
          </div>
          <button type="button" disabled={pending || good.length === 0 || check.missing.length > 0} aria-busy={pending}
            onClick={() => start(async () => setRes(await importSites(orgId, good.map((r) => r.row))))}
            className="inline-flex h-12 items-center justify-self-start rounded-full bg-tunnel px-6 font-semibold text-paper disabled:opacity-40">{t("importNow", { n: good.length })}</button>
          {res?.error && <Notice tone="bad">{t("importFailed")}</Notice>}
          {res?.ok && <Notice tone={dbErrors.length ? "warn" : "ok"}>{t("importDone", { inserted: Number(res.result?.inserted ?? 0), updated: Number(res.result?.updated ?? 0) })}{dbErrors.length ? ` ${t("importDbErrors", { n: dbErrors.length })}` : ""}</Notice>}
          {dbErrors.length > 0 && <ul className="text-sm text-wine">{dbErrors.slice(0, 50).map((e) => <li key={e.row}>{e.code}: {e.error}</li>)}</ul>}
        </section>
      )}
    </div>
  );
}
