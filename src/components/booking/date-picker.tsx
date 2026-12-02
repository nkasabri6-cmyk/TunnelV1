"use client";
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { bookingCalendar, type Day } from "@/lib/actions/booking";

/** Choose a day from real availability (no double booking: the server checks again and locks the day at checkout). */
export function DatePicker({ offeringId, value, onChange }: { offeringId: string; value: string | null; onChange: (d: string) => void }) {
  const t = useTranslations("booking");
  const locale = useLocale();
  const [days, setDays] = useState<Day[] | null>(null);
  useEffect(() => {
    let alive = true;
    bookingCalendar(offeringId, new Date().toISOString().slice(0, 10), 42).then((d) => { if (alive) setDays(d); });
    return () => { alive = false; };
  }, [offeringId]);
  const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { ...o, timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
  if (!days) return <div className="skeleton h-40 rounded-[16px]" aria-busy="true" aria-label={t("loading")} />;
  const free = days.filter((d) => d.available).length;
  return (
    <fieldset className="grid gap-2">
      <legend className="font-bold">{t("chooseDate")}</legend>
      <p className="text-sm text-ink-soft">{free ? t("freeDays", { count: free }) : t("noneFree")}</p>
      <div className="grid grid-cols-7 gap-1.5" role="radiogroup" aria-label={t("chooseDate")}>
        {days.map((d) => {
          const on = value === d.day;
          return (
            <button key={d.day} type="button" role="radio" aria-checked={on} disabled={!d.available} onClick={() => onChange(d.day)}
              aria-label={`${fmt(d.day, { weekday: "long", day: "numeric", month: "long" })}${d.available ? "" : ` — ${t("unavailable")}`}`}
              className={`grid h-14 place-items-center rounded-[12px] text-center leading-tight transition-colors
                ${on ? "bg-tunnel text-paper" : d.available ? "bg-paper ring-1 ring-line hover:ring-tunnel" : "bg-canvas text-ink-soft/50 line-through"}`}>
              <span className="text-[0.65rem] font-semibold">{fmt(d.day, { weekday: "short" })}</span>
              <span className="text-base font-bold">{fmt(d.day, { day: "numeric" })}</span>
            </button>
          );
        })}
      </div>
      {value && <p className="text-sm font-semibold text-tunnel">{t("chosen", { date: fmt(value, { weekday: "long", day: "numeric", month: "long" }) })}</p>}
    </fieldset>
  );
}
