"use client";
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { addDepartment, applyTaskTemplate, saveTaskTemplate, type TsState } from "@/lib/actions/team-structure";

const control = "h-11 rounded-[12px] border border-line bg-paper px-3";
const btn = "h-11 rounded-full bg-ink px-5 font-semibold text-paper disabled:opacity-50";
function Status({ s, okText }: { s: TsState; okText?: string }) {
  const t = useTranslations("teamOps");
  if (!s) return null;
  return <span role="status" className={`text-sm font-semibold ${s.error ? "text-bad" : "text-ok"}`}>{s.error ? t(`e_${s.error}`) : okText ?? t("saved")}</span>;
}

export function DepartmentForm({ org }: { org: string }) {
  const t = useTranslations("teamOps");
  const [s, run, pending] = useActionState<TsState, FormData>(addDepartment, null);
  return (
    <form action={run} className="flex flex-wrap items-end gap-3" data-testid="department-form">
      <input type="hidden" name="org" value={org} />
      <label className="grid gap-1 text-sm font-semibold">{t("deptName")}<input name="name" required maxLength={60} className={control} /></label>
      <button disabled={pending} className={btn}>{t("deptAdd")}</button><Status s={s} />
    </form>
  );
}

export function TemplateForm({ org }: { org: string }) {
  const t = useTranslations("teamOps");
  // controlled, so a refused line doesn't wipe what was typed (form actions reset uncontrolled fields)
  const [name, setName] = useState(""); const [lines, setLines] = useState("");
  const [s, run, pending] = useActionState<TsState, FormData>(async (prev, f) => {
    const r = await saveTaskTemplate(prev, f); if (r?.ok) { setName(""); setLines(""); } return r;
  }, null);
  return (
    <form action={run} className="grid gap-3 rounded-[16px] bg-cream p-4" data-testid="template-form">
      <input type="hidden" name="org" value={org} />
      <label className="grid gap-1 text-sm font-semibold">{t("tplName")}<input name="name" required maxLength={80} className={control} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="grid gap-1 text-sm font-semibold">{t("tplSteps")}
        <textarea name="lines" required rows={6} value={lines} onChange={(e) => setLines(e.target.value)} className="rounded-[12px] border border-line bg-paper px-3 py-2" placeholder={t("tplPlaceholder")} dir="auto" /></label>
      <p className="text-xs text-ink-soft">{t("tplHint")}</p>
      <div className="flex flex-wrap items-center gap-3"><button disabled={pending} className={btn}>{t("tplSave")}</button><Status s={s} /></div>
    </form>
  );
}

export function ApplyTemplateForm({ project, templates, today }: { project: string; templates: { id: string; name: string }[]; today: string }) {
  const t = useTranslations("teamOps");
  const [s, run, pending] = useActionState<TsState, FormData>(applyTaskTemplate, null);
  return (
    <form action={run} className="flex flex-wrap items-end gap-3" data-testid="apply-template">
      <input type="hidden" name="project" value={project} />
      <label className="grid gap-1 text-sm font-semibold">{t("tplChoose")}
        <select name="tpl" required className={control}>{templates.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label className="grid gap-1 text-sm font-semibold">{t("tplStart")}<input name="start" type="date" required defaultValue={today} className={control} /></label>
      <button disabled={pending} className={btn}>{t("tplApply")}</button>
      <Status s={s} okText={s?.ok ? t("tplApplied", { n: Number(s.ok) }) : undefined} />
    </form>
  );
}
