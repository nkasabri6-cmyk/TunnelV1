import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { Wordmark } from "@/components/brand/logo";
import { TextArea, TextField } from "@/components/ui/field";
import { SocialForm } from "@/components/social-center/forms";
import { reviewDecide } from "@/lib/actions/social-center";
import { mediaUrl } from "@/lib/media";
import { NETWORKS, textFor } from "@/lib/social";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };
type R = { title: string; body: string; variants: Record<string, string>; networks: string[]; format: string; media: string[]; scheduled_at: string | null; status: string; business: string; client: string | null;
  feedback: { name: string; decision: string; comment: string | null; at: string }[] };

/** Client approval page — no account needed; the private link is the key. */
export default async function Review({ params }: { params: Promise<{ locale: Locale; token: string }> }) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  const [t, format] = await Promise.all([getTranslations("sc"), getFormatter()]);
  const supabase = await createClient();
  const { data, error } = /^rv_[a-f0-9]{64}$/.test(token) ? await supabase.rpc("social_review_get", { p_token: token }) : { data: null, error: null };
  const r = (error ? null : data) as R | null;
  return (
    <main id="main" className="mx-auto max-w-3xl px-5 py-10 sm:px-8">
      <Wordmark className="h-7 w-auto text-tunnel" />
      {!r ? <p className="mt-10 rounded-[16px] bg-cream p-5 font-semibold" data-testid="review-invalid">{t("rvInvalid")}</p> : (
        <>
          <h1 className="mt-8 text-3xl font-extrabold">{t("rvTitle")}: {r.title}</h1>
          <p className="mt-1 text-ink-soft">{t("rvFrom", { business: r.business })}{r.client ? ` · ${t("rvFor", { client: r.client })}` : ""}{r.scheduled_at ? ` · ${t("rvScheduled", { date: format.dateTime(new Date(r.scheduled_at), { dateStyle: "medium", timeStyle: "short" }) })}` : ""}</p>
          {r.media.length > 0 && (
            <div className="mt-6 flex gap-3 overflow-x-auto">{r.media.map((m) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={m} src={mediaUrl(m)!} alt="" className="h-64 w-auto rounded-[16px] object-cover" />))}</div>
          )}
          <div className="mt-6 grid gap-3">
            {r.networks.map((n) => (
              <section key={n} className="rounded-[16px] p-4 ring-1 ring-line" data-network={n}>
                <p className="flex items-center gap-2 text-sm font-bold"><span aria-hidden className="size-2.5 rounded-full" style={{ background: NETWORKS.find((x) => x.key === n)?.color }} />{t(`n_${n}`)} · {t(`f_${r.format}`)}</p>
                <p className="mt-2 whitespace-pre-line" dir="auto">{textFor(r.body, r.variants, n)}</p>
              </section>
            ))}
          </div>
          {r.feedback.length > 0 && <ul className="mt-6 grid gap-2 text-sm">{r.feedback.map((f, i) => <li key={i} className="rounded-[12px] bg-cream p-3"><b>{f.name}</b> {t(`d_${f.decision}`)}{f.comment ? `: ${f.comment}` : ""}</li>)}</ul>}
          {r.status === "in_review" ? (
            <div className="mt-8 grid gap-3 rounded-[20px] bg-sky/40 p-5" data-testid="review-form">
              <SocialForm action={reviewDecide} submit={t("rvApprove")} className="grid gap-3">
                <input type="hidden" name="token" value={token} /><input type="hidden" name="decision" value="approved" />
                <TextField name="name" label={t("rvName")} required maxLength={80} />
                <TextArea name="comment" label={t("rvComment")} maxLength={2000} rows={2} />
              </SocialForm>
              <details><summary className="cursor-pointer font-semibold text-wine">{t("rvChanges")}</summary>
                <SocialForm action={reviewDecide} submit={t("rvChanges")} variant="quiet" className="mt-3 grid gap-3" testId="changes-form">
                  <input type="hidden" name="token" value={token} /><input type="hidden" name="decision" value="changes" />
                  <TextField id="c-name" name="name" label={t("rvName")} required maxLength={80} />
                  <TextArea id="c-comment" name="comment" label={t("rvComment")} required minLength={3} maxLength={2000} rows={3} />
                </SocialForm>
              </details>
            </div>
          ) : <p className="mt-8 rounded-[16px] bg-cream p-4 font-semibold">{t("rvDone")}</p>}
        </>
      )}
    </main>
  );
}
