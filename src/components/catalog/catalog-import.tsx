"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { importOfferings, type ImportState } from "@/lib/actions/catalog";
import { checkCatalogImport, type CatalogChecked } from "@/lib/domain/catalog-tools";
import { csvCell, parseCsv } from "@/lib/domain/outdoor";
import { Notice } from "@/components/ui/notice";

/** Add many products from Excel or CSV: each row becomes a draft built on a template, checked before anything is saved. */
export function CatalogImport({ orgId, templates }: { orgId: string; templates: { key: string; title: string }[] }) {
  const t = useTranslations("catalogTools");
  const [file, setFile] = useState("");
  const [check, setCheck] = useState<{ rows: CatalogChecked[]; missing: string[] } | null>(null);
  const [readErr, setReadErr] = useState(false);
  const [res, setRes] = useState<ImportState>(null);
  const [pending, start] = useTransition();
  async function read(f: File | undefined) {
    if (!f) return;
    setRes(null); setReadErr(false); setFile(f.name);
    try {
      const grid = /\.xlsx$/i.test(f.name)
        ? ((await (await import("read-excel-file")).default(f)) as unknown as (string | number | boolean | null)[][])
        : parseCsv(await f.text());
      setCheck(checkCatalogImport(grid));
    } catch { setReadErr(true); setCheck(null); }
  }
  const good = check?.rows.filter((r) => !r.errors.length) ?? [];
  const bad = check?.rows.filter((r) => r.errors.length) ?? [];
  const sample = [["title", "template", "summary", "lead_days", "shipping_fee"], [templates[0]?.title ?? "", templates[0]?.key ?? "", "", "3", "0"]];
  const href = "data:text/csv;charset=utf-8," + encodeURIComponent("﻿" + sample.map((r) => r.map(csvCell).join(",")).join("\r\n"));
  return (
    <details className="mt-12 rounded-[20px] p-5 ring-1 ring-line" data-testid="catalog-import">
      <summary className="cursor-pointer text-xl font-extrabold">{t("importTitle")}</summary>
      <div className="mt-4 grid gap-4">
        <p className="max-w-[62ch] text-ink-soft">{t("importHelp")}</p>
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex h-12 cursor-pointer items-center rounded-full bg-tunnel px-6 font-semibold text-paper hover:bg-tunnel-deep">
            {t("chooseFile")}
            <input type="file" accept=".xlsx,.csv,text/csv" className="sr-only" onChange={(e) => read(e.target.files?.[0])} data-testid="catalog-import-file" />
          </label>
          <a href={href} download="tunnel-catalog-template.csv" className="font-semibold text-tunnel underline-offset-4 hover:underline">{t("template")}</a>
          {file && <span className="text-sm text-ink-soft" dir="ltr">{file}</span>}
        </div>
        <details className="text-sm text-ink-soft"><summary className="cursor-pointer font-semibold">{t("templatesList")}</summary>
          <ul className="mt-2 grid gap-1 sm:grid-cols-2">{templates.map((p) => <li key={p.key}><code dir="ltr">{p.key}</code> — {p.title}</li>)}</ul></details>
        {readErr && <Notice tone="bad">{t("readError")}</Notice>}
        {check && (
          <div className="grid gap-3" data-testid="catalog-import-preview">
            {check.missing.length > 0 && <Notice tone="bad">{t("missingCols", { cols: check.missing.join(", ") })}</Notice>}
            <p className="font-semibold">{t("ready", { good: good.length, bad: bad.length })}</p>
            {bad.length > 0 && <ul className="max-h-48 overflow-y-auto rounded-[12px] bg-wine-tint/40 p-3 text-sm">{bad.map((r) => <li key={r.line}>{t("line", { n: r.line })} {r.row.title}: {r.errors.map((e) => t(`ie_${e}`)).join(", ")}</li>)}</ul>}
            <button type="button" disabled={pending || !good.length || check.missing.length > 0} aria-busy={pending}
              onClick={() => start(async () => setRes(await importOfferings(orgId, good.map((r) => ({ line: r.line, row: r.row })))))}
              className="h-12 justify-self-start rounded-full bg-ink px-6 font-bold text-paper disabled:opacity-40">{t("importNow", { n: good.length })}</button>
            {res?.error && <Notice tone="bad">{t("failed")}</Notice>}
            {res?.ok && <Notice tone={res.failed?.length ? "warn" : "ok"}>{t("imported", { n: res.inserted ?? 0 })}{res.failed?.length ? ` ${t("importedFailed", { n: res.failed.length })}` : ""}</Notice>}
          </div>
        )}
      </div>
    </details>
  );
}
