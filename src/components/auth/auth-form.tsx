"use client";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { requestReset, signIn, signUp, updatePassword, type AuthState } from "@/lib/actions/auth";
import { TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { Notice } from "@/components/ui/notice";
import { PasswordField } from "@/components/auth/password-field";

type Mode = "login" | "signup" | "forgot" | "reset";
const ACTIONS = { login: signIn, signup: signUp, forgot: requestReset, reset: updatePassword };

export function AuthForm({ mode, next, initialError }: { mode: Mode; next?: string; initialError?: string }) {
  const t = useTranslations("auth");
  const te = useTranslations("errors");
  const [state, action] = useActionState<AuthState, FormData>(ACTIONS[mode], initialError ? { error: initialError } : null);
  const own = ["invalidCredentials", "emailNotConfirmed", "confirmFailed", "signupClosed", "termsRequired", "resetExpired", "samePassword"];
  const errorText = (k?: string) => (k ? (own.includes(k) ? t(k) : te(k)) : null);

  if (state?.sentTo) {
    return (
      <div className="grid gap-3 rounded-[16px] bg-cream p-5" role="status">
        <h2 className="text-xl font-bold">{mode === "forgot" ? t("resetSentTitle") : t("checkEmailTitle")}</h2>
        <p className="text-ink-soft">{mode === "forgot" ? t("resetSentBody", { email: state.sentTo }) : t("checkEmailBody", { email: state.sentTo })}</p>
      </div>
    );
  }
  const v = state?.values ?? {};
  const qs = next ? `?next=${encodeURIComponent(next)}` : "";
  return (
    <form action={action} className="grid gap-4" key={state?.error ? JSON.stringify(state) : "form"}>
      {state?.error && <Notice tone="bad">{errorText(state.error)}</Notice>}
      {next && <input type="hidden" name="next" value={next} />}
      {mode === "signup" && <TextField name="full_name" label={t("fullName")} defaultValue={v.full_name} autoComplete="name" required minLength={2} />}
      {mode === "signup" && <TextField name="phone" type="tel" label={t("phone")} defaultValue={v.phone} autoComplete="tel" inputMode="tel" required dir="ltr" />}
      {mode !== "reset" && <TextField name="email" type="email" label={t("email")} defaultValue={v.email} autoComplete="email" required dir="ltr" />}
      {mode !== "forgot" && (
        <PasswordField label={mode === "reset" ? t("newPassword") : t("password")} hint={mode !== "login" ? t("passwordHint") : undefined}
          autoComplete={mode === "login" ? "current-password" : "new-password"} />
      )}
      {mode === "login" && <Link href="/forgot" className="-mt-1 justify-self-start text-sm font-semibold text-ink-soft underline-offset-4 hover:text-ink hover:underline">{t("forgot")}</Link>}
      {mode === "signup" && (
        <label className="flex items-start gap-3 text-[0.95rem]">
          <input type="checkbox" name="terms" required className="mt-1 size-5 shrink-0 accent-[var(--color-tunnel)]" />
          <span>{t.rich("termsAgree", { terms: (c) => <Link href="/legal/customer_terms" className="font-semibold underline">{c}</Link>, privacy: (c) => <Link href="/legal/privacy" className="font-semibold underline">{c}</Link> })}</span>
        </label>
      )}
      <SubmitButton size="lg" className="mt-1 w-full">{t(`${mode}Cta`)}</SubmitButton>
      {mode === "login" && <p className="text-center text-[0.95rem] text-ink-soft">{t("noAccount")} <Link href={`/signup${qs}`} className="font-semibold text-tunnel underline-offset-4 hover:underline">{t("toSignupShort")}</Link></p>}
      {mode === "signup" && <p className="text-center text-[0.95rem] text-ink-soft">{t("haveAccount")} <Link href={`/login${qs}`} className="font-semibold text-tunnel underline-offset-4 hover:underline">{t("toLoginShort")}</Link></p>}
      {mode === "forgot" && <Link href="/login" className="text-center text-[0.95rem] font-semibold text-tunnel underline-offset-4 hover:underline">{t("backToLogin")}</Link>}
    </form>
  );
}
