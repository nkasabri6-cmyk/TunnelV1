"use client";
import { useActionState, useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { EmailState } from "@/lib/actions/email";
import { Notice } from "@/components/ui/notice";
import { Button } from "@/components/ui/button";
import { TextArea, TextField } from "@/components/ui/field";
import { renderEmail, samplePayload, type Content, type Locale } from "@/lib/email/render";

type Action = (s: EmailState, f: FormData) => Promise<EmailState>;

/** One server action per form. Keeps what was typed after an error; shows the result in the Email Center's words. */
export function EmailForm({ action, children, submit, ok, className = "grid gap-3", variant = "quiet", testId, inline = false }: {
  action: Action; children?: React.ReactNode; submit: string; ok?: string; className?: string; variant?: "quiet" | "primary" | "danger" | "ghost"; testId?: string; inline?: boolean;
}) {
  const t = useTranslations("emailCenter");
  const [state, run, pending] = useActionState<EmailState, FormData>(action, null);
  const [, start] = useTransition();
  const onSend = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    start(async () => { run(fd); });
  };
  const msg = state?.error
    ? t.has(`e_${state.error}`) ? (state.error === "testFailed" && state.info ? t("testFailed", { info: state.info }) : t(`e_${state.error}`)) : state.error
    : null;
  const info = state?.ok && state.info && t.has(`reason_${state.info}`) ? t(`reason_${state.info}`) : null;
  return (
    <form onSubmit={onSend} className={className} data-testid={testId}>
      {!inline && msg && <Notice tone="bad">{msg}{state?.error === "validation" && state.info ? ` (${state.info})` : ""}</Notice>}
      {!inline && state?.ok && ok && <Notice tone="ok">{ok}{info ? ` ${info}` : ""}</Notice>}
      {children}
      <Button type="submit" variant={variant} size={inline ? "sm" : "md"} disabled={pending} aria-busy={pending} className="justify-self-start">{submit}</Button>
      {inline && (msg || (state?.ok && ok)) && <span role="status" className={`text-sm ${msg ? "text-bad" : "text-ok"}`}>{msg ?? ok}</span>}
    </form>
  );
}

/** Email preview in a sandboxed frame (no scripts), desktop or phone width. */
export function PreviewFrame({ html, title }: { html: string; title: string }) {
  const t = useTranslations("emailCenter");
  const [mobile, setMobile] = useState(false);
  return (
    <div className="grid gap-3">
      <div role="group" aria-label={t("previewTitle")} className="flex gap-2">
        {([false, true] as const).map((m) => (
          <button key={String(m)} type="button" onClick={() => setMobile(m)} aria-pressed={mobile === m}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold ring-1 ${mobile === m ? "bg-ink text-paper ring-ink" : "ring-line hover:ring-ink"}`}>
            {m ? t("mobile") : t("desktop")}
          </button>
        ))}
      </div>
      <div className="overflow-hidden rounded-[20px] bg-[#f2f1ef] ring-1 ring-line">
        <iframe title={title} sandbox="" srcDoc={html} data-testid="email-preview"
          className={`mx-auto block h-[720px] border-0 bg-[#f2f1ef] transition-[width] ${mobile ? "w-[375px] max-w-full" : "w-full"}`} />
      </div>
    </div>
  );
}

/** Content editor with a live preview built by the same renderer the dispatcher uses. */
export function TemplateEditor({ templateKey, locale, content, version, variables, category, marketing, siteUrl, supportEmail, brandVersion = "v1", action }: {
  templateKey: string; locale: Locale; content: Content; version: number; brandVersion?: "v1" | "v2"; variables: string[]; category: string; marketing: boolean; siteUrl: string; supportEmail: string; action: Action;
}) {
  const t = useTranslations("emailCenter");
  const [c, setC] = useState<Content>(content);
  const [seen, setSeen] = useState(version);
  if (seen !== version) { setSeen(version); setC(content); }   // a restore or another admin's save: show the new current version
  const r = useMemo(() => renderEmail({ locale, content: c, payload: samplePayload(locale), brand: { siteUrl, supportEmail, version: brandVersion }, marketing, category, unsubscribeUrl: marketing ? `${siteUrl}/unsubscribe` : null }), [c, locale, siteUrl, supportEmail, marketing, category, brandVersion]);
  const set = (k: keyof Content) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setC((x) => ({ ...x, [k]: e.target.value }));
  const dir = locale === "en" ? "ltr" : "rtl";
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <EmailForm action={action} submit={t("save")} ok={t("saved")} variant="primary" testId="template-form">
        <input type="hidden" name="key" value={templateKey} />
        <input type="hidden" name="locale" value={locale} />
        <TextField name="subject" label={t("subject")} value={c.subject} onChange={set("subject")} dir={dir} required maxLength={200} />
        <TextField name="preheader" label={t("preheader")} hint={t("preheaderHint")} value={c.preheader ?? ""} onChange={set("preheader")} dir={dir} maxLength={200} />
        <TextField name="heading" label={t("heading")} value={c.heading} onChange={set("heading")} dir={dir} required maxLength={200} />
        <TextArea name="body" label={t("body")} hint={t("bodyHint", { example: "{{order_number}}" })} value={c.body} onChange={set("body")} dir={dir} rows={7} required maxLength={6000} />
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField name="cta_label" label={t("ctaLabel")} value={c.cta_label ?? ""} onChange={set("cta_label")} dir={dir} maxLength={60} />
          <TextField name="cta_path" label={t("ctaPath")} hint={t("ctaPathHint")} value={c.cta_path ?? ""} onChange={set("cta_path")} dir="ltr" maxLength={300} />
        </div>
        {variables.length > 0 && (
          <div className="text-sm">
            <p className="font-semibold">{t("variables")}</p>
            <ul className="mt-1.5 flex flex-wrap gap-1.5" dir="ltr">
              {variables.map((v) => <li key={v}><code className="rounded-md bg-mist px-2 py-0.5">{`{{${v}}}`}</code></li>)}
            </ul>
          </div>
        )}
        {r.missing.length > 0 && <Notice tone="warn">{t("missingVars", { list: r.missing.join(", ") })}</Notice>}
      </EmailForm>
      <div className="grid content-start gap-2">
        <p className="text-sm font-semibold">{t("previewTitle")}</p>
        <p className="rounded-[14px] bg-mist px-4 py-3 text-sm" dir={dir}><span className="font-bold">{r.subject}</span><span className="text-ink-soft"> — {r.preheader}</span></p>
        <PreviewFrame html={r.html} title={t("previewTitle")} />
      </div>
    </div>
  );
}
