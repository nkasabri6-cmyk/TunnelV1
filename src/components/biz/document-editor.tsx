"use client";
import { useMemo, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { saveDocument, type BizState } from "@/lib/actions/biz";
import { SelectField, TextArea, TextField } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { docTotals, shekelFmt, type DocLine } from "@/lib/domain/documents";

type Opt = { id: string; label: string };
export type DocValues = {
  id?: string; kind: "quote" | "work_order" | "invoice_record"; client_id: string | null; project_id: string | null; status: string;
  issue_date: string; valid_until: string | null; due_date?: string | null; items: DocLine[]; discount: number; vat_exempt: boolean; notes: string | null; external_ref: string | null;
};

/** Line items are edited in shekels; the server stores agorot and recomputes totals in the DB (this preview mirrors that rule). */
export function DocumentEditor({ orgId, orgSlug, value, clients, projects }: { orgId: string; orgSlug: string; value: DocValues; clients: Opt[]; projects: Opt[] }) {
  const t = useTranslations("biz");
  const locale = useLocale();
  const [lines, setLines] = useState(() => (value.items.length ? value.items : [{ description: "", qty: 1, unit_price: 0 }])
    .map((l, i) => ({ key: i, description: l.description, qty: String(l.qty), price: value.id ? String(l.unit_price / 100) : String(l.unit_price) })));
  const [discount, setDiscount] = useState(value.discount ? String(value.discount / 100) : "");
  const [vatExempt, setVatExempt] = useState(value.vat_exempt);
  const [state, setState] = useState<BizState>(null);
  const [pending, start] = useTransition();
  const parsed = lines.map((l) => ({ description: l.description.trim(), qty: Number(l.qty), unit_price: Number(l.price) }));
  const totals = useMemo(() => docTotals(parsed.map((l) => ({ ...l, unit_price: Math.round((l.unit_price || 0) * 100), qty: l.qty || 0 })),
    Math.round((Number(discount) || 0) * 100), vatExempt), [parsed, discount, vatExempt]);
  const money = (a: number) => shekelFmt(a, locale);

  function submit(form: FormData) {
    start(async () => {
      const res = await saveDocument({
        id: value.id, org_id: orgId, org_slug: orgSlug, kind: value.kind,
        client_id: (form.get("client_id") as string) || null, project_id: (form.get("project_id") as string) || null,
        status: form.get("status") as string, issue_date: form.get("issue_date") as string, valid_until: (form.get("valid_until") as string) || null,
        ...(form.get("due_date") ? { due_date: form.get("due_date") as string } : {}),
        items: parsed.filter((l) => l.description), discount: Math.round((Number(discount) || 0) * 100), vat_exempt: vatExempt,
        notes: (form.get("notes") as string) ?? "", external_ref: (form.get("external_ref") as string) ?? "",
      });
      setState(res ?? null);
    });
  }

  const cell = "w-full rounded-[var(--radius-field)] border border-line bg-sheet px-3 py-2 focus:border-tunnel focus:outline-none";
  return (
    <form action={submit} className="grid gap-6">
      {state?.error && <Notice tone="bad">{t(`err_${state.error}`)}</Notice>}
      {state?.ok && <Notice tone="ok">{t(`ok_${state.ok}`)}</Notice>}
      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField name="client_id" label={t("client")} defaultValue={value.client_id ?? ""}>
          <option value="">{t("noClient")}</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </SelectField>
        <SelectField name="project_id" label={t("project")} defaultValue={value.project_id ?? ""}>
          <option value="">{t("noProject")}</option>{projects.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </SelectField>
        <SelectField name="status" label={t("status")} defaultValue={value.status}>
          {(["draft", "sent", "accepted", "rejected", "paid", "cancelled"] as const).map((k) => <option key={k} value={k}>{t(`dstatus_${k}`)}</option>)}
        </SelectField>
        <TextField name="issue_date" type="date" label={t("issueDate")} required defaultValue={value.issue_date} />
        {value.kind === "quote" && <TextField name="valid_until" type="date" label={t("validUntil")} defaultValue={value.valid_until ?? ""} />}
        {value.kind === "invoice_record" && value.due_date !== undefined && <TextField name="due_date" type="date" label={t("dueDate")} defaultValue={value.due_date ?? ""} />}
        {value.kind === "invoice_record" && <TextField name="external_ref" dir="ltr" label={t("externalRef")} hint={t("externalRefHint")} maxLength={80} defaultValue={value.external_ref ?? ""} />}
      </div>

      <fieldset className="grid gap-2">
        <legend className="mb-2 text-lg font-extrabold">{t("lines")}</legend>
        <div className="hidden grid-cols-[1fr_6rem_8rem_8rem_2.5rem] gap-2 px-1 text-sm text-ink-soft sm:grid">
          <span>{t("lineDescription")}</span><span>{t("qty")}</span><span>{t("unitPrice")}</span><span className="text-end">{t("lineTotal")}</span><span />
        </div>
        {lines.map((l, i) => (
          <div key={l.key} className="grid grid-cols-[1fr_1fr_auto] gap-2 rounded-[12px] border border-line p-2 sm:grid-cols-[1fr_6rem_8rem_8rem_2.5rem] sm:items-center sm:border-0 sm:p-0">
            <input aria-label={t("lineDescription")} className={`${cell} col-span-3 sm:col-span-1`} value={l.description} maxLength={300}
              onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} />
            <input aria-label={t("qty")} type="number" min={0} step="any" inputMode="decimal" className={cell} value={l.qty}
              onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} />
            <input aria-label={t("unitPrice")} type="number" min={0} step="0.01" inputMode="decimal" className={cell} value={l.price}
              onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} />
            <span className="hidden text-end tabular-nums sm:block">{money(Math.round((Number(l.qty) || 0) * (Number(l.price) || 0) * 100))}</span>
            <button type="button" aria-label={t("removeLine")} disabled={lines.length === 1}
              className="size-10 rounded-full text-bad hover:bg-bad/8 disabled:opacity-30"
              onClick={() => setLines(lines.filter((_, j) => j !== i))}>×</button>
          </div>
        ))}
        <div>
          <Button type="button" variant="quiet" size="sm" disabled={lines.length >= 100}
            onClick={() => setLines([...lines, { key: Math.max(...lines.map((x) => x.key)) + 1, description: "", qty: "1", price: "" }])}>
            + {t("addLine")}
          </Button>
        </div>
      </fieldset>

      <div className="grid gap-6 sm:grid-cols-[1fr_20rem]">
        <TextArea name="notes" label={t("docNotes")} maxLength={4000} defaultValue={value.notes ?? ""} />
        <dl className="grid content-start gap-2 rounded-[var(--radius-panel)] bg-sheet p-5 tabular-nums">
          <div className="flex items-center justify-between gap-4">
            <dt>{t("discount")}</dt>
            <dd><input aria-label={t("discount")} type="number" min={0} step="0.01" inputMode="decimal" className={`${cell} w-28 text-end`} value={discount} onChange={(e) => setDiscount(e.target.value)} /></dd>
          </div>
          <div className="flex justify-between"><dt>{t("subtotal")}</dt><dd>{money(totals.subtotal)}</dd></div>
          <div className="flex items-center justify-between">
            <dt><label className="flex items-center gap-2"><input type="checkbox" checked={vatExempt} onChange={(e) => setVatExempt(e.target.checked)} className="size-4 accent-tunnel" />{t("vatExempt")}</label></dt>
            <dd>{money(totals.vat)}</dd>
          </div>
          <div className="mt-2 flex justify-between border-t border-line pt-3 text-xl font-extrabold"><dt>{t("total")}</dt><dd>{money(totals.total)}</dd></div>
        </dl>
      </div>
      <div><Button type="submit" disabled={pending || !parsed.some((l) => l.description)} aria-busy={pending}>{value.id ? t("save") : t("createDocument")}</Button></div>
    </form>
  );
}
