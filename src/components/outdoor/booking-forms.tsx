"use client";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { addBookings, reportIssue, type SiteState } from "@/lib/actions/outdoor";
import { addDays, isoDay } from "@/lib/domain/outdoor";
import { SelectField, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { Notice } from "@/components/ui/notice";

export function SiteBookingForm({ siteId }: { siteId: string }) {
  const t = useTranslations("outdoorBiz");
  const to = useTranslations("outdoor");
  const te = useTranslations("errors");
  const [s, action] = useActionState<SiteState, FormData>(addBookings, null);
  const today = isoDay(new Date());
  const taken = (s?.result?.taken as string[] | undefined) ?? [];
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="sites" value={siteId} />
      {s?.error && <Notice tone="bad">{te.has(s.error) ? te(s.error) : t(s.error)}</Notice>}
      {s?.ok && (taken.length ? <Notice tone="bad">{t("datesTaken")}</Notice> : <Notice tone="ok">{t("bookingsAdded", { n: 1 })}</Notice>)}
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField name="kind" id="bk-kind" label={t("bookingKind")}>{["manual", "hold", "block", "maintenance"].map((k) => <option key={k} value={k}>{t(`kind_${k}`)}</option>)}</SelectField>
        <TextField name="client" id="bk-client" label={t("client")} maxLength={120} />
        <TextField name="starts" id="bk-starts" type="date" label={to("from")} min={today} defaultValue={addDays(today, 7)} required />
        <TextField name="ends" id="bk-ends" type="date" label={to("to")} min={today} defaultValue={addDays(today, 20)} required />
      </div>
      <TextField name="note" id="bk-note" label={t("bookingNote")} maxLength={500} />
      <SubmitButton variant="quiet" className="justify-self-start">{t("addBooking")}</SubmitButton>
    </form>
  );
}

export function IssueForm({ orgId, sites, crew, siteId }: { orgId: string; sites: { id: string; label: string }[]; crew: { id: string; name: string }[]; siteId?: string }) {
  const t = useTranslations("outdoorBiz");
  const te = useTranslations("errors");
  const [s, action] = useActionState<SiteState, FormData>(reportIssue, null);
  return (
    <form action={action} className="grid gap-3" key={s?.ok ? Date.now() : "f"}>
      <input type="hidden" name="org" value={orgId} />
      {s?.error && <Notice tone="bad">{te.has(s.error) ? te(s.error) : t(s.error)}</Notice>}
      {s?.ok && <Notice tone="ok">{t("issueSaved")}</Notice>}
      <div className="grid gap-3 sm:grid-cols-2">
        {siteId ? <input type="hidden" name="site" value={siteId} /> : (
          <SelectField name="site" id="is-site" label={t("site")} required>{sites.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</SelectField>
        )}
        <SelectField name="kind" id="is-kind" label={t("issueKind")}>{["damage", "lighting", "screen", "cleaning", "permit", "other"].map((k) => <option key={k} value={k}>{t(`ik_${k}`)}</option>)}</SelectField>
        <TextField name="title" id="is-title" label={t("issueTitle")} required minLength={2} maxLength={140} />
        <SelectField name="assignee" id="is-assignee" label={t("assignTo")}><option value="">{t("nobody")}</option>{crew.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</SelectField>
      </div>
      <TextField name="note" id="is-note" label={t("bookingNote")} maxLength={2000} />
      <SubmitButton variant="quiet" className="justify-self-start">{t("reportIssue")}</SubmitButton>
    </form>
  );
}
