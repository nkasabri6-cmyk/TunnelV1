import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { Wordmark } from "@/components/brand/logo";
import { CCForm } from "@/components/client-center/cc-form";
import { TextField } from "@/components/ui/field";
import { signContract } from "@/lib/actions/client-center";
import { shekelFmt } from "@/lib/domain/documents";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };
type K = { title: string; terms: string; starts_on: string; ends_on: string | null; monthly_fee: number | null; auto_renew: boolean; status: string; signed_name: string | null; signed_at: string | null;
  terms_hash: string | null; business: string; logo: string | null; client: string; company: string | null; brand: string | null };

/** Contract approval page — no account needed; the private link is the key. */
export default async function SignPage({ params }: { params: Promise<{ locale: Locale; token: string }> }) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  const [t, format] = await Promise.all([getTranslations("cc"), getFormatter()]);
  const supabase = await createClient();
  const { data, error } = /^ct_[a-f0-9]{64}$/.test(token) ? await supabase.rpc("contract_public_get", { p_token: token }) : { data: null, error: null };
  const k = (error ? null : data) as K | null;
  const day = (d: string) => format.dateTime(new Date(d), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <main id="main" className="mx-auto max-w-3xl px-5 py-10 sm:px-8">
      <Wordmark className="h-7 w-auto text-tunnel" />
      {!k ? <p className="mt-10 rounded-[16px] bg-cream p-5 font-semibold" data-testid="sign-invalid">{t("signInvalid")}</p> : (
        <>
          <p className="mt-8 text-sm font-semibold text-ink-soft">{t("contractFrom", { business: k.business })}</p>
          <h1 className="mt-1 text-3xl font-extrabold">{k.title}</h1>
          <p className="mt-1 text-ink-soft">{t("contractFor", { client: k.company ?? k.client })}{k.brand ? ` · ${k.brand}` : ""}</p>
          <dl className="mt-6 grid gap-3 rounded-[16px] bg-sheet p-4 text-sm ring-1 ring-line sm:grid-cols-3">
            <div><dt className="text-ink-soft">{t("startsOn")}</dt><dd className="font-semibold">{day(k.starts_on)}</dd></div>
            <div><dt className="text-ink-soft">{t("endsOn")}</dt><dd className="font-semibold">{k.ends_on ? day(k.ends_on) : t("openEnded")}</dd></div>
            <div><dt className="text-ink-soft">{t("monthlyFee")}</dt><dd className="font-semibold">{k.monthly_fee ? `${shekelFmt(k.monthly_fee, locale)} ${t("plusVat")}` : "—"}</dd></div>
          </dl>
          <section className="mt-6 rounded-[16px] p-5 ring-1 ring-line" aria-label={t("terms")}><p className="whitespace-pre-line leading-relaxed" dir="auto" data-testid="terms">{k.terms}</p></section>
          {k.auto_renew && <p className="mt-3 text-sm text-ink-soft">{t("autoRenewNote")}</p>}
          {k.status === "sent" ? (
            <div className="mt-8 grid gap-4 rounded-[20px] bg-sky/40 p-5" data-testid="sign-form">
              <CCForm action={signContract} submit={t("signNow")} className="grid gap-3">
                <input type="hidden" name="token" value={token} /><input type="hidden" name="decision" value="sign" />
                <TextField name="name" label={t("fullName")} required minLength={2} maxLength={120} autoComplete="name" />
                <label className="flex items-start gap-2"><input type="checkbox" name="agree" required className="mt-1 size-4 accent-tunnel" /><span>{t("agreeTerms")}</span></label>
              </CCForm>
              <details><summary className="cursor-pointer text-sm font-semibold text-wine">{t("declineContract")}</summary>
                <CCForm action={signContract} submit={t("declineContract")} variant="quiet" className="mt-3 grid gap-3" testId="decline-form">
                  <input type="hidden" name="token" value={token} /><input type="hidden" name="decision" value="decline" />
                  <TextField id="d-name" name="name" label={t("fullName")} required minLength={2} maxLength={120} />
                </CCForm>
              </details>
              <p className="text-xs text-ink-soft">{t("signNotice")}</p>
            </div>
          ) : (
            <p className="mt-8 rounded-[16px] bg-cream p-4 font-semibold" data-testid="sign-done">
              {k.status === "signed" && k.signed_at ? t("signedBy", { name: k.signed_name ?? "", date: format.dateTime(new Date(k.signed_at), { dateStyle: "medium", timeStyle: "short" }) }) : t(`ks_${k.status}`)}
            </p>
          )}
          {k.terms_hash && <p className="mt-4 text-xs text-ink-soft" dir="ltr">{t("fingerprint")}: {k.terms_hash}</p>}
        </>
      )}
    </main>
  );
}
