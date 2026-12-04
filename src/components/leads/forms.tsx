"use client";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { saveLeadForm, submitLead, type LeadState } from "@/lib/actions/lead-forms";
import { Button } from "@/components/ui/button";

export function LeadFormEditor({ children, submit }: { children: React.ReactNode; submit: string }) {
  const t = useTranslations("leads");
  const [state, run, pending] = useActionState<LeadState, FormData>(saveLeadForm, null);
  const [, start] = useTransition();
  return (
    <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => { run(fd); }); }}>
      {children}
      <div className="flex items-center gap-2">
        <Button type="submit" size="sm" disabled={pending}>{submit}</Button>
        {state && <span role="status" className={`text-sm font-semibold ${state.error ? "text-bad" : "text-ok"}`}>{state.error ? t(`e_${state.error}`) : t(state.ok!)}</span>}
      </div>
    </form>
  );
}

/** Builds a tracked link for a campaign and copies it. */
export function UtmBuilder({ base }: { base: string }) {
  const t = useTranslations("leads");
  const [src, setSrc] = useState("instagram"); const [med, setMed] = useState("social"); const [camp, setCamp] = useState("");
  const [copied, setCopied] = useState(false);
  const q = new URLSearchParams({ utm_source: src.trim(), utm_medium: med.trim(), ...(camp.trim() ? { utm_campaign: camp.trim() } : {}) });
  const url = `${base}?${q.toString()}`;
  const input = "h-10 rounded-[10px] border border-line bg-paper px-3";
  return (
    <div className="grid gap-2" data-testid="utm-builder">
      <div className="grid gap-2 sm:grid-cols-3 [&>*]:min-w-0">
        <label className="grid gap-1 text-xs font-semibold">{t("utmSource")}<input value={src} onChange={(e) => setSrc(e.target.value)} dir="ltr" className={input} /></label>
        <label className="grid gap-1 text-xs font-semibold">{t("utmMedium")}<input value={med} onChange={(e) => setMed(e.target.value)} dir="ltr" className={input} /></label>
        <label className="grid gap-1 text-xs font-semibold">{t("utmCampaign")}<input value={camp} onChange={(e) => setCamp(e.target.value)} dir="ltr" className={input} /></label>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <code dir="ltr" className="block min-w-0 truncate rounded-[10px] bg-mist px-3 py-2 text-xs" data-testid="utm-url">{url}</code>
        <button type="button" className="h-9 rounded-full bg-ink px-4 text-sm font-semibold text-paper" onClick={async () => { try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch {} }}>
          <span aria-live="polite">{copied ? t("copied") : t("copy")}</span>
        </button>
      </div>
    </div>
  );
}

/** The public form: keeps the UTM and referrer of the visit, a hidden field catches bots. */
export function PublicLeadForm({ form, askEmail, askMessage }: { form: string; askEmail: boolean; askMessage: boolean }) {
  const t = useTranslations("leads");
  const [state, run, pending] = useActionState<LeadState, FormData>(submitLead, null);
  const [, start] = useTransition();
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search); const f = ref.current; if (!f) return;
    for (const k of ["utm_source", "utm_medium", "utm_campaign"]) (f.elements.namedItem(k) as HTMLInputElement).value = q.get(k) ?? "";
    (f.elements.namedItem("referrer") as HTMLInputElement).value = document.referrer.slice(0, 300);
  }, []);
  if (state?.ok) return <p role="status" className="rounded-[18px] bg-[#D7EFFF] p-6 text-lg font-bold text-[#351E28]" data-testid="lead-thanks">{state.thankYou || t("thanks")}</p>;
  const input = "h-12 w-full rounded-[12px] border border-line bg-paper px-4 text-[1.02rem]";
  return (
    <form ref={ref} className="grid gap-4" data-testid="lead-form" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => { run(fd); }); }}>
      <input type="hidden" name="form" value={form} />
      {["utm_source", "utm_medium", "utm_campaign", "referrer"].map((k) => <input key={k} type="hidden" name={k} />)}
      <div aria-hidden className="absolute -start-[9999px] h-0 overflow-hidden"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      <label className="grid gap-1.5 font-semibold">{t("fName")}<input name="name" required minLength={2} maxLength={120} autoComplete="name" className={input} /></label>
      <label className="grid gap-1.5 font-semibold">{t("fPhone")}<input name="phone" required type="tel" dir="ltr" autoComplete="tel" pattern="\+?[0-9][0-9\- ]{7,16}" className={input} /></label>
      {askEmail && <label className="grid gap-1.5 font-semibold">{t("fEmail")}<input name="email" type="email" dir="ltr" autoComplete="email" className={input} /></label>}
      {askMessage && <label className="grid gap-1.5 font-semibold">{t("fMessage")}<textarea name="message" rows={4} maxLength={2000} className="w-full rounded-[12px] border border-line bg-paper p-4" /></label>}
      <button type="submit" disabled={pending} className="h-12 rounded-full bg-[#351E28] px-6 font-bold text-[#D7EFFF] disabled:opacity-60">{t("send")}</button>
      {state?.error && <p role="status" className="font-semibold text-bad">{t(`s_${state.error}`)}</p>}
      <p className="text-xs text-ink-soft">{t("consent")}</p>
    </form>
  );
}
