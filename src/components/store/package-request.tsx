"use client";
import { useActionState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { requestPackage, type StoreState } from "@/lib/actions/store";
import { Button, buttonClass } from "@/components/ui/button";

/** Ask the business for a bundle. It becomes a quote request the business answers with a real quote. */
export function PackageRequest({ pkg, workspaces, signedIn, loginHref }: { pkg: string; workspaces: { id: string; name: string }[]; signedIn: boolean; loginHref: string }) {
  const t = useTranslations("store");
  const [state, run, pending] = useActionState<StoreState, FormData>(requestPackage, null);
  const [, start] = useTransition();
  if (!signedIn || workspaces.length === 0) return <Link href={loginHref} className={buttonClass("quiet")}>{t("signInToRequest")}</Link>;
  if (state?.ok) return <p role="status" className="rounded-[14px] bg-ok/10 p-3 font-semibold text-ok">{t("pkgRequested")}</p>;
  return (
    <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => { run(fd); }); }}>
      <input type="hidden" name="package" value={pkg} />
      {workspaces.length > 1
        ? <select name="buyer" aria-label="workspace" className="h-11 rounded-[var(--radius-field)] border border-line bg-sheet px-3">{workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
        : <input type="hidden" name="buyer" value={workspaces[0].id} />}
      <input name="note" maxLength={500} placeholder={t("pkgNote")} aria-label={t("pkgNote")} className="h-11 rounded-[var(--radius-field)] border border-line bg-sheet px-3" />
      <Button type="submit" disabled={pending} aria-busy={pending}>{t("requestPackage")}</Button>
      {state?.error && <p role="alert" className="text-sm text-bad">{t.has(`e_${state.error}`) ? t(`e_${state.error}`) : t("e_saveFailed")}</p>}
    </form>
  );
}
