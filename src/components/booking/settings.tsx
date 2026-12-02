"use client";
import { useActionState, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { blockDay, saveBooking, type BookingState } from "@/lib/actions/booking";
import { SubmitButton } from "@/components/ui/submit-button";

const field = "h-11 w-full rounded-[12px] border border-line bg-paper px-3 text-base";

export function BookingSettings({ id, initial }: { id: string; initial: { enabled: boolean; capacity: number; min_notice_days: number; horizon_days: number; weekdays: number[] } }) {
  const t = useTranslations("booking");
  const locale = useLocale();
  const [state, action] = useActionState<BookingState, FormData>(saveBooking, null);
  const [on, setOn] = useState(initial.enabled);
  const dayName = (i: number) => new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 0, 4 + i)));
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="id" value={id} />
      <label className="flex items-center gap-3 font-semibold"><input type="checkbox" name="enabled" checked={on} onChange={(e) => setOn(e.target.checked)} className="size-5 accent-[var(--color-tunnel)]" />{t("enable")}</label>
      <div className={`grid gap-4 sm:grid-cols-3 ${on ? "" : "opacity-50"}`}>
        <label className="grid gap-1 text-sm font-semibold">{t("capacity")}<input name="capacity" type="number" min={1} max={50} defaultValue={initial.capacity} className={field} /></label>
        <label className="grid gap-1 text-sm font-semibold">{t("notice")}<input name="min_notice_days" type="number" min={0} max={60} defaultValue={initial.min_notice_days} className={field} /></label>
        <label className="grid gap-1 text-sm font-semibold">{t("horizon")}<input name="horizon_days" type="number" min={7} max={365} defaultValue={initial.horizon_days} className={field} /></label>
      </div>
      <fieldset className={on ? "" : "opacity-50"}>
        <legend className="text-sm font-semibold">{t("workdays")}</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {[0, 1, 2, 3, 4, 5, 6].map((d) => (
            <label key={d} className="flex items-center gap-1.5 rounded-full px-3 py-1.5 ring-1 ring-line">
              <input type="checkbox" name="weekdays" value={d} defaultChecked={initial.weekdays.includes(d)} className="size-4 accent-[var(--color-tunnel)]" />{dayName(d)}
            </label>
          ))}
        </div>
      </fieldset>
      <div><SubmitButton>{t("save")}</SubmitButton></div>
      {state?.ok && <p role="status" className="font-semibold text-ok">{t("saved")}</p>}
      {state?.error && <p role="alert" className="font-semibold text-bad">{t("err_validation")}</p>}
    </form>
  );
}

export function BlockDayForm({ org, offering }: { org: string; offering: string }) {
  const t = useTranslations("booking");
  const [state, action] = useActionState<BookingState, FormData>(blockDay, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="org" value={org} />
      <label className="grid gap-1 text-sm font-semibold">{t("day")}<input name="day" type="date" required className={field} /></label>
      <label className="grid min-w-0 flex-1 gap-1 text-sm font-semibold">{t("reason")}<input name="note" maxLength={200} className={field} /></label>
      <label className="flex items-center gap-2 pb-3 text-sm"><input type="checkbox" name="offering" value={offering} className="size-4 accent-[var(--color-tunnel)]" />{t("onlyThis")}</label>
      <SubmitButton variant="quiet">{t("block")}</SubmitButton>
      {state?.error && <p role="alert" className="w-full text-sm font-semibold text-bad">{t("err_validation")}</p>}
    </form>
  );
}
