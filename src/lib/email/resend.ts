import "server-only";

/** Minimal Resend REST client (server only — the API key never reaches the browser). */
const API = "https://api.resend.com";

export function resendKey() {
  return process.env.RESEND_API_KEY ?? "";
}

export type SendInput = { from: string; to: string; subject: string; html: string; text: string; replyTo?: string; headers?: Record<string, string>; idempotencyKey: string };
export type SendResult = { ok: true; id: string } | { ok: false; status: number; error: string; retry: boolean };

export async function resendSend(i: SendInput): Promise<SendResult> {
  const key = resendKey();
  if (!key) return { ok: false, status: 0, error: "not_configured", retry: false };
  try {
    const res = await fetch(`${API}/emails`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": i.idempotencyKey },
      body: JSON.stringify({ from: i.from, to: [i.to], subject: i.subject, html: i.html, text: i.text, reply_to: i.replyTo, headers: i.headers }),
      signal: AbortSignal.timeout(15000),
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
    if (res.ok && data.id) return { ok: true, id: data.id };
    return { ok: false, status: res.status, error: (data.message ?? data.name ?? `http_${res.status}`).slice(0, 300), retry: res.status === 429 || res.status >= 500 };
  } catch (e) {
    return { ok: false, status: 0, error: (e instanceof Error ? e.message : "network").slice(0, 300), retry: true };
  }
}

export type DomainCheck =
  | { ok: true; domain: string; status: string; records: { type: string; name: string; value: string; status: string }[] }
  | { ok: false; error: string };

/** Real connection test: lists domains with the key and finds the sending domain. */
export async function resendDomain(domain: string): Promise<DomainCheck> {
  const key = resendKey();
  if (!key) return { ok: false, error: "not_configured" };
  try {
    const res = await fetch(`${API}/domains`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15000) });
    if (!res.ok) return { ok: false, error: `http_${res.status}` };
    const list = ((await res.json()) as { data?: { id: string; name: string; status: string }[] }).data ?? [];
    const d = list.find((x) => x.name === domain);
    if (!d) return { ok: false, error: "domain_not_found" };
    const det = await fetch(`${API}/domains/${d.id}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15000) });
    const info = (await det.json().catch(() => ({}))) as { records?: { record?: string; type: string; name: string; value: string; status: string }[] };
    return {
      ok: true,
      domain: d.name,
      status: d.status,
      records: (info.records ?? []).map((r) => ({ type: `${r.record ?? ""} ${r.type}`.trim(), name: r.name, value: r.value, status: r.status })),
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message.slice(0, 200) : "network" };
  }
}
