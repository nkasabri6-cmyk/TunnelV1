"use client";
import { useActionState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { EmailState } from "@/lib/actions/email";
import { Notice } from "@/components/ui/notice";
import { Button } from "@/components/ui/button";

type Pref = { topic: string; email: boolean; in_app: boolean; push: boolean; essential: boolean };

/** Per-topic channel switches plus separate marketing consent. */
export function PreferencesForm({ action, prefs, marketing }: { action: (s: EmailState, f: FormData) => Promise<EmailState>; prefs: Pref[]; marketing: boolean }) {
  const t = useTranslations("notifs");
  const [state, run, pending] = useActionState<EmailState, FormData>(action, null);
  const [, start] = useTransition();
  return (
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => { run(fd); }); }} className="grid gap-5" data-testid="prefs">
      {state?.error && <Notice tone="bad">{state.error}</Notice>}
      {state?.ok && <Notice tone="ok">{t("saved")}</Notice>}
      <div className="rounded-[20px] bg-paper ring-1 ring-line">
        <table className="w-full table-fixed text-sm">
          <thead><tr className="text-xs text-ink-soft sm:text-sm"><th className="px-4 py-3 text-start font-semibold" /><th className="w-[4.5rem] px-1 py-3 font-semibold sm:w-24">{t("ch_email")}</th><th className="w-[4.5rem] px-1 py-3 font-semibold sm:w-24">{t("ch_in_app")}</th><th className="w-[4.5rem] px-1 py-3 font-semibold sm:w-24">{t("ch_push")}</th></tr></thead>
          <tbody className="divide-y divide-line">
            {prefs.map((p) => (
              <tr key={p.topic}>
                <th scope="row" className="px-4 py-3 text-start font-semibold">{t(`t_${p.topic}`)}</th>
                {(["email", "in_app", "push"] as const).map((ch) => {
                  const locked = p.essential && ch === "email";
                  return (
                    <td key={ch} className="px-1 py-3 text-center">
                      <input type="checkbox" name={`${p.topic}:${ch}`} defaultChecked={locked || p[ch]} disabled={locked} aria-label={`${t(`t_${p.topic}`)} — ${t(`ch_${ch}`)}`} className="size-5 accent-[var(--color-tunnel)]" />
                      {locked && <input type="hidden" name={`${p.topic}:${ch}`} value="on" />}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-ink-soft">{t("pushSoon")}</p>
      <label className="flex items-start gap-3 rounded-[20px] bg-paper p-4 ring-1 ring-line">
        <input type="checkbox" name="marketing" defaultChecked={marketing} className="mt-0.5 size-5 accent-[var(--color-tunnel)]" />
        <span><span className="block font-semibold">{t("marketing")}</span><span className="block text-sm text-ink-soft">{t("marketingHint")}</span></span>
      </label>
      <Button type="submit" disabled={pending} aria-busy={pending} className="justify-self-start">{t("save")}</Button>
    </form>
  );
}
