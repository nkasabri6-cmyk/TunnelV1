"use client";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { browserClient } from "@/lib/supabase/browser";

type Factor = { id: string; friendly_name?: string | null; factor_type: string; status: string; created_at: string };
const input = "h-12 w-40 rounded-[12px] border border-line bg-paper px-4 text-center text-xl tracking-[0.3em]";

/** Account → Security: turn on two-step verification with an authenticator app, or turn it off. */
export function MfaSettings() {
  const t = useTranslations("mfa");
  const router = useRouter();
  const sb = browserClient();
  const [factors, setFactors] = useState<Factor[] | null>(null);
  const [enroll, setEnroll] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const { data } = await sb.auth.mfa.listFactors();
    setFactors(((data?.all ?? []) as Factor[]).filter((f) => f.factor_type === "totp"));
  }, [sb]);
  useEffect(() => { void load(); }, [load]);
  const verified = factors?.filter((f) => f.status === "verified") ?? [];

  async function start() {
    setBusy(true); setMsg(null);
    // drop half-finished setups first, so a new QR always works
    for (const f of factors?.filter((x) => x.status !== "verified") ?? []) await sb.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: `TUNNEL ${new Date().toISOString().slice(0, 10)}` });
    setBusy(false);
    if (error || !data) { setMsg({ error: "enroll" }); return; }
    setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  }
  async function confirm() {
    if (!enroll) return;
    setBusy(true);
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: enroll.id, code: code.trim() });
    setBusy(false);
    if (error) { setMsg({ error: "code" }); return; }
    setEnroll(null); setCode(""); setMsg({ ok: "on" }); await load(); router.refresh();
  }
  async function remove(id: string) {
    setBusy(true);
    const { error } = await sb.auth.mfa.unenroll({ factorId: id });
    setBusy(false);
    if (error) { setMsg({ error: "off" }); return; }
    setMsg({ ok: "offDone" }); await load(); router.refresh();
  }
  if (!factors) return <p className="text-ink-soft">{t("loading")}</p>;
  return (
    <div className="grid gap-5" data-testid="mfa-settings">
      <p className={`rounded-[16px] p-4 font-semibold ${verified.length ? "bg-ok/10 text-ok" : "bg-mist"}`} data-mfa={verified.length ? "on" : "off"}>{verified.length ? t("statusOn") : t("statusOff")}</p>
      {verified.map((f) => (
        <div key={f.id} className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] p-4 ring-1 ring-line">
          <span><span className="block font-semibold">{t("app")}</span><span className="text-sm text-ink-soft" dir="ltr">{f.friendly_name}</span></span>
          <button type="button" disabled={busy} onClick={() => void remove(f.id)} className="h-10 rounded-full px-4 font-semibold text-bad ring-1 ring-line">{t("turnOff")}</button>
        </div>
      ))}
      {!verified.length && !enroll && <button type="button" disabled={busy} onClick={() => void start()} className="h-12 w-fit rounded-full bg-ink px-6 font-bold text-paper">{t("turnOn")}</button>}
      {enroll && (
        <div className="grid gap-4 rounded-[20px] p-5 ring-1 ring-line" data-testid="mfa-enroll">
          <ol className="grid list-decimal gap-1 ps-5 text-[0.98rem]"><li>{t("step1")}</li><li>{t("step2")}</li><li>{t("step3")}</li></ol>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={enroll.qr} alt={t("qrAlt")} className="size-48 rounded-[12px] bg-white p-2 ring-1 ring-line" />
          <p className="text-sm">{t("manual")} <code dir="ltr" className="select-all rounded bg-mist px-2 py-1 font-mono" data-testid="mfa-secret">{enroll.secret}</code></p>
          <div className="flex flex-wrap items-center gap-3">
            <label className="grid gap-1 text-sm font-semibold">{t("code")}<input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" dir="ltr" className={input} /></label>
            <button type="button" disabled={busy || code.length !== 6} onClick={() => void confirm()} className="h-12 self-end rounded-full bg-ink px-6 font-bold text-paper disabled:opacity-50">{t("confirm")}</button>
          </div>
        </div>
      )}
      {msg && <p role="status" className={`font-semibold ${msg.error ? "text-bad" : "text-ok"}`}>{msg.error ? t(`e_${msg.error}`) : t(msg.ok!)}</p>}
    </div>
  );
}

/** After the password: the code from the authenticator app. */
export function MfaChallenge({ next }: { next: string }) {
  const t = useTranslations("mfa");
  const sb = browserClient();
  const [code, setCode] = useState(""); const [error, setError] = useState(false); const [busy, setBusy] = useState(false);
  async function go(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(false);
    const { data } = await sb.auth.mfa.listFactors();
    const f = (data?.totp ?? [])[0];
    if (!f) { window.location.assign(next); return; }
    const { error: err } = await sb.auth.mfa.challengeAndVerify({ factorId: f.id, code: code.trim() });
    setBusy(false);
    if (err) { setError(true); return; }
    window.location.assign(next);
  }
  return (
    <form onSubmit={go} className="grid justify-items-start gap-4" data-testid="mfa-challenge">
      <label className="grid gap-1 font-semibold">{t("code")}<input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" autoFocus dir="ltr" className={input} /></label>
      <button type="submit" disabled={busy || code.length !== 6} className="h-12 rounded-full bg-ink px-6 font-bold text-paper disabled:opacity-50">{t("verify")}</button>
      {error && <p role="status" className="font-semibold text-bad">{t("e_code")}</p>}
    </form>
  );
}
