"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { createQuoteRequest } from "@/lib/actions/orders";
import { BriefForm, DraftNote, briefErrors, useBriefDraft, type BriefField } from "./brief-form";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";

const control = "w-full rounded-[var(--radius-field)] border border-line bg-sheet px-3.5 py-2.5 focus:border-tunnel focus:outline-none";

export function RfqForm({ orgId, orgSlug, categories, categoryId, offeringId, vendor, fields, customer = false }: {
  customer?: boolean; orgId: string; orgSlug: string; categories: { id: string; label: string }[]; categoryId: string;
  offeringId: string | null; vendor: { id: string; name: string } | null; fields: BriefField[];
}) {
  const t = useTranslations("orders");
  const router = useRouter();
  const pathname = usePathname();
  const [title, setTitle] = useState("");
  const [brief, setBrief, draftRestored, clearDraft] = useBriefDraft(`rfq:${categoryId}`);
  const [bmin, setBmin] = useState(""); const [bmax, setBmax] = useState(""); const [date, setDate] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const errs = briefErrors(fields, brief);
  return (
    <div className="grid gap-6">
      {vendor ? <Notice tone="info">{t("rfqToVendor", { name: vendor.name })}</Notice> : <Notice tone="info">{t("rfqOpen")}</Notice>}
      {err && <Notice tone="bad">{t(`err_${err}`)}</Notice>}
      <label className="grid gap-1.5"><span className="font-semibold">{t("category")}</span>
        <select className={control} value={categoryId} disabled={!!offeringId}
          onChange={(e) => router.replace(`${pathname}?category=${e.target.value}${vendor ? `&vendor=${vendor.id}` : ""}`)}>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select></label>
      <label className="grid gap-1.5"><span className="font-semibold">{t("rfqTitle")}</span>
        <input className={control} value={title} maxLength={140} onChange={(e) => setTitle(e.target.value)} aria-invalid={show && title.trim().length < 3} /></label>
      {draftRestored && <DraftNote onClear={clearDraft} />}
      <BriefForm fields={fields} value={brief} onChange={setBrief} errors={show ? errs : []} />
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="grid gap-1.5"><span className="font-semibold">{t("budgetMin")}</span><input className={control} type="number" min={0} dir="ltr" value={bmin} onChange={(e) => setBmin(e.target.value)} /></label>
        <label className="grid gap-1.5"><span className="font-semibold">{t("budgetMax")}</span><input className={control} type="number" min={0} dir="ltr" value={bmax} onChange={(e) => setBmax(e.target.value)} /></label>
        <label className="grid gap-1.5"><span className="font-semibold">{t("neededBy")}</span><input className={control} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      </div>
      <Button className="justify-self-start" disabled={pending} onClick={() => {
        setShow(true);
        if (errs.length || title.trim().length < 3) return;
        start(async () => {
          const sent = brief; clearDraft();
          const r = await createQuoteRequest({ orgId, orgSlug, categoryId, offeringId, vendorId: vendor?.id ?? null, title, brief,
            budgetMin: bmin ? Math.round(Number(bmin) * 100) : null, budgetMax: bmax ? Math.round(Number(bmax) * 100) : null, neededBy: date || null, customer });
          if (r?.error) { setErr(r.error); setBrief(sent); }
        });
      }}>{t("sendRfq")}</Button>
    </div>
  );
}
