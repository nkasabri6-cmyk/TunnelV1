"use client";
import { useId, useState } from "react";
import { useTranslations } from "next-intl";

/** Password input with a show/hide toggle (keyboard and screen-reader friendly). */
export function PasswordField({ label, hint, name = "password", autoComplete }: { label: string; hint?: string; name?: string; autoComplete: string }) {
  const t = useTranslations("auth");
  const id = useId();
  const [show, setShow] = useState(false);
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="font-semibold">{label}</label>
      <div className="relative">
        <input id={id} name={name} type={show ? "text" : "password"} required minLength={8} maxLength={72} autoComplete={autoComplete} dir="ltr"
          className="h-12 w-full rounded-[12px] border border-line bg-paper ps-3.5 pe-24 text-base focus:border-ink focus:outline-none" />
        <button type="button" onClick={() => setShow((s) => !s)} aria-pressed={show} aria-controls={id}
          className="absolute inset-y-1.5 end-1.5 rounded-[9px] px-3 text-sm font-semibold text-ink-soft hover:bg-mist hover:text-ink">
          {show ? t("hidePassword") : t("showPassword")}
        </button>
      </div>
      {hint && <p className="text-sm text-ink-soft">{hint}</p>}
    </div>
  );
}
