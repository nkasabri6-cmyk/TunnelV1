import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { OutdoorTabs } from "@/components/outdoor/vendor-tabs";
import { ActionForm } from "@/components/outdoor/action-form";
import { F } from "@/components/outdoor/fields";
import { saveOutdoorReminders } from "@/lib/actions/outdoor";
import { hasOutdoorReminders } from "@/lib/data/features";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

/** Automatic reminders to customers and to the company itself, sent once a day through the email center. */
export default async function Reminders({ params }: { params: Promise<{ locale: Locale; org: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!can("catalog.manage") || !(await hasOutdoorReminders())) notFound();
  const t = await getTranslations("outdoorBiz");
  const supabase = await createClient();
  const { data } = await supabase.from("outdoor_reminder_settings").select("*").eq("org_id", ws.id).maybeSingle();
  const s = data ?? { enabled: true, artwork_days: 7, starts_days: 3, ends_days: 14, late_install: true };
  const check = "flex items-center gap-2 text-[0.95rem] font-semibold";
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="mb-4 text-[clamp(1.8rem,4vw,2.4rem)] font-extrabold tracking-[-0.01em]">{t("tabReminders")}</h1>
      <OutdoorTabs slug={ws.slug} active="/reminders" manage />
      <p className="mb-5 max-w-[70ch] rounded-[16px] bg-cream p-4 text-[0.95rem]">{t("remindersLead")}</p>
      <section className="rounded-[18px] bg-paper p-5 ring-1 ring-line">
        <ActionForm action={saveOutdoorReminders} submit={t("remindersSave")} ok={t("remindersSaved")} className="grid gap-4" testId="reminders-form">
          <input type="hidden" name="org" value={ws.id} />
          <label className={check}><input type="checkbox" name="enabled" defaultChecked={s.enabled} className="size-5" />{t("remindersOn")}</label>
          <div className="grid gap-4 sm:grid-cols-3 [&>*]:min-w-0">
            <F label={t("remArtwork")} name="artwork" type="number" min={1} max={30} defaultValue={s.artwork_days} hint={t("remArtworkHint")} />
            <F label={t("remStarts")} name="starts" type="number" min={1} max={30} defaultValue={s.starts_days} hint={t("remStartsHint")} />
            <F label={t("remEnds")} name="ends" type="number" min={1} max={60} defaultValue={s.ends_days} hint={t("remEndsHint")} />
          </div>
          <label className={check}><input type="checkbox" name="late" defaultChecked={s.late_install} className="size-5" />{t("remLate")}</label>
        </ActionForm>
      </section>
      <p className="mt-4 text-sm text-ink-soft">{t("remindersHonest")}</p>
    </div>
  );
}
