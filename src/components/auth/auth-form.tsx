"use client";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { signIn, signUp, type AuthState } from "@/lib/actions/auth";
import { TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { Notice } from "@/components/ui/notice";

export function AuthForm({ mode, next, initialError }: { mode: "login" | "signup"; next?: string; initialError?: string }) {
  const t = useTranslations("auth");
  const te = useTranslations("errors");
  const [state, action] = useActionState<AuthState, FormData>(mode === "login" ? signIn : signUp, initialError ? { error: initialError } : null);
  const errorText = (k?: string) => (k ? (["invalidCredentials", "emailNotConfirmed", "confirmFailed", "signupClosed"].includes(k) ? t(k) : te(k)) : null);

  if (state?.sentTo) {
    return (
      <div className="grid gap-3" role="status">
        <h2 className="text-2xl font-extrabold">{t("checkEmailTitle")}</h2>
        <p className="text-ink-soft">{t("checkEmailBody", { email: state.sentTo })}</p>
      </div>
    );
  }
  const qs = next ? `?next=${encodeURIComponent(next)}` : "";
  return (
    <form action={action} className="grid gap-5" noValidate={false}>
      {state?.error && <Notice tone="bad">{errorText(state.error)}</Notice>}
      {next && <input type="hidden" name="next" value={next} />}
      {mode === "signup" && <TextField name="full_name" label={t("fullName")} autoComplete="name" required minLength={2} />}
      <TextField name="email" type="email" label={t("email")} autoComplete="email" required dir="ltr" />
      <TextField name="password" type="password" label={t("password")} hint={mode === "signup" ? t("passwordHint") : undefined}
        autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={8} dir="ltr" />
      <SubmitButton className="mt-1">{mode === "login" ? t("loginCta") : t("signupCta")}</SubmitButton>
      {mode === "signup" && <p className="text-sm text-ink-soft">{t("termsNote")}</p>}
      <Link href={`${mode === "login" ? "/signup" : "/login"}${qs}`} className="text-[0.95rem] font-semibold text-tunnel underline-offset-4 hover:underline">
        {mode === "login" ? t("toSignup") : t("toLogin")}
      </Link>
    </form>
  );
}
