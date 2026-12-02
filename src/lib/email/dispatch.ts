import "server-only";
import { IS_DEMO } from "@/lib/demo/config";
import { adminClient } from "@/lib/supabase/admin";
import { SITE_URL } from "@/lib/supabase/env";
import { renderEmail, type Content, type Locale, type Payload } from "./render";
import { resendSend } from "./resend";
import { blockReason } from "./gate";
export { blockReason };
import { unsubscribeUrl } from "./links";

/** Backoff after a temporary failure, by attempt number. After the last one the message is marked failed. */
export const BACKOFF_MIN = [1, 5, 30, 120, 360];

export type EmailSettings = {
  status: "not_configured" | "failed" | "connected";
  sending_enabled: boolean;
  rate_per_minute: number;
  domain: string | null;
  reply_to: string;
  support_phone: string;
  [k: `from_${string}`]: string;
};

type Row = { id: string; template_key: string; locale: Locale; to_email: string; to_user: string | null; payload: Payload; marketing: boolean; attempts: number };

export async function dispatchQueue(): Promise<{ ok: boolean; reason?: string; sent?: number; failed?: number; blocked?: number }> {
  const db = adminClient();
  if (IS_DEMO) {
    if (!db) return { ok: false, reason: "demo" };
    const { data } = await db.rpc("email_block_demo");
    return { ok: true, reason: "demo", blocked: Number(data ?? 0) };
  }
  if (!db) return { ok: false, reason: "no_service_key" };
  const { data: s } = await db.from("email_settings").select("*").single<EmailSettings>();
  const reason = blockReason(s);
  if (reason) return { ok: false, reason };
  const { data: rows } = await db.rpc("email_claim", { p_limit: s!.rate_per_minute });
  let sent = 0, failed = 0;
  const cache = new Map<string, { tpl: { category: string; sender: string; marketing: boolean; enabled: boolean; essential: boolean }; content: Content | null }>();
  for (const r of (rows ?? []) as Row[]) {
    const ck = `${r.template_key}:${r.locale}`;
    if (!cache.has(ck)) {
      const [{ data: tpl }, { data: v }] = await Promise.all([
        db.from("email_templates").select("category,sender,marketing,enabled,essential").eq("key", r.template_key).single(),
        db.from("email_template_versions").select("subject,preheader,heading,body,cta_label,cta_path").eq("template_key", r.template_key).eq("locale", r.locale).order("version", { ascending: false }).limit(1).maybeSingle(),
      ]);
      cache.set(ck, { tpl: tpl!, content: v as Content | null });
    }
    const { tpl, content } = cache.get(ck)!;
    const finish = (patch: Record<string, unknown>) => db.from("email_outbox").update(patch).eq("id", r.id);
    if (!content) { await finish({ status: "failed", last_error: "no content for locale" }); failed++; continue; }
    if (!tpl.enabled && !tpl.essential) { await finish({ status: "cancelled", last_error: "template disabled" }); continue; }
    const { data: supp } = await db.from("email_suppressions").select("reason").eq("email", r.to_email).maybeSingle();
    if (supp) { await finish({ status: "suppressed", last_error: `suppressed: ${supp.reason}` }); continue; }
    let unsub: string | null = null;
    if (r.marketing) {
      const { data: c } = await db.from("marketing_consents").select("consent").eq("user_id", r.to_user ?? "").maybeSingle();
      unsub = await unsubscribeUrl(SITE_URL, r.to_user);
      if (!c?.consent) { await finish({ status: "cancelled", last_error: "no marketing consent" }); continue; }
      if (!unsub) { await finish({ status: "failed", last_error: "no unsubscribe link (EMAIL_LINK_SECRET)" }); failed++; continue; }
    }
    const out = renderEmail({ locale: r.locale, content, payload: r.payload ?? {}, marketing: r.marketing, category: tpl.category, unsubscribeUrl: unsub,
      brand: { siteUrl: SITE_URL, supportEmail: s!.reply_to, supportPhone: s!.support_phone } });
    const headers: Record<string, string> = { "X-Entity-Ref-ID": r.id };
    if (unsub) { headers["List-Unsubscribe"] = `<${unsub.replace("/unsubscribe?", "/api/email/unsubscribe?")}>`; headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click"; }
    const res = await resendSend({ from: s![`from_${tpl.sender}`] ?? s!.from_notifications, to: r.to_email, subject: out.subject, html: out.html, text: out.text, replyTo: s!.reply_to, headers, idempotencyKey: r.id });
    if (res.ok) { await finish({ status: "sent", provider_id: res.id, subject: out.subject, sent_at: new Date().toISOString(), last_error: null }); sent++; continue; }
    const wait = BACKOFF_MIN[r.attempts - 1];
    if (res.retry && wait !== undefined) await finish({ status: "queued", last_error: res.error, next_attempt_at: new Date(Date.now() + wait * 60000).toISOString() });
    else {
      await finish({ status: "failed", last_error: res.error });
      if (res.status === 422) await db.from("email_suppressions").upsert({ email: r.to_email, reason: "invalid", note: res.error.slice(0, 300) });
      failed++;
    }
  }
  return { ok: true, sent, failed };
}
