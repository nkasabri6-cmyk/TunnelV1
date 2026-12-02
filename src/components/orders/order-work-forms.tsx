"use client";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { addStep, assignStep, startOrderWork, type WorkState } from "@/lib/actions/order-work";
import { SubmitButton } from "@/components/ui/submit-button";

const field = "h-10 rounded-[10px] border border-line bg-paper px-3 text-base";

export function StartWorkForm({ order, steps }: { order: string; steps: string[] }) {
  const t = useTranslations("work");
  const [state, action] = useActionState<WorkState, FormData>(startOrderWork, null);
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="order" value={order} />
      <label className="grid gap-1.5 font-semibold">{t("stepsLabel")}
        <textarea name="steps" rows={Math.min(steps.length + 1, 8)} defaultValue={steps.join("\n")} required maxLength={6000}
          className="rounded-[12px] border border-line bg-paper p-3 text-base font-normal" />
        <span className="text-sm font-normal text-ink-soft">{t("stepsHint")}</span>
      </label>
      <div><SubmitButton>{t("start")}</SubmitButton></div>
      {state?.error && <p role="alert" className="text-sm font-semibold text-bad">{t(`err_${state.error}`)}</p>}
    </form>
  );
}

export function AssignForm({ id, title, assignee, due, members }: { id: string; title: string; assignee: string | null; due: string | null; members: { id: string; label: string }[] }) {
  const t = useTranslations("work");
  const [state, action] = useActionState<WorkState, FormData>(assignStep, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <select name="assignee_id" defaultValue={assignee ?? ""} aria-label={`${t("assignee")}: ${title}`} className={`${field} min-w-0 flex-1`}>
        <option value="">{t("unassigned")}</option>
        {members.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
      </select>
      <input type="date" name="due_date" defaultValue={due ?? ""} aria-label={`${t("due")}: ${title}`} className={`${field} w-[10.5rem]`} />
      <SubmitButton size="sm" variant="quiet" aria-label={`${t("save")}: ${title}`}>{t("save")}</SubmitButton>
      {state?.ok && <span role="status" className="text-sm font-semibold text-ok">{t("saved")}</span>}
      {state?.error && <span role="alert" className="text-sm font-semibold text-bad">{t(`err_${state.error}`)}</span>}
    </form>
  );
}

export function AddStepForm({ org, project }: { org: string; project: string }) {
  const t = useTranslations("work");
  const [state, action] = useActionState<WorkState, FormData>(addStep, null);
  return (
    <form action={action} className="flex flex-wrap gap-2">
      <input type="hidden" name="org" value={org} /><input type="hidden" name="project" value={project} />
      <input name="title" required maxLength={200} placeholder={t("newStep")} aria-label={t("newStep")} className={`${field} min-w-0 flex-1`} />
      <SubmitButton size="sm" variant="quiet">{t("add")}</SubmitButton>
      {state?.error && <span role="alert" className="text-sm font-semibold text-bad">{t(`err_${state.error}`)}</span>}
    </form>
  );
}
