import { NextResponse, type NextRequest } from "next/server";
import { adminClient } from "@/lib/supabase/admin";
import { RESEND_EVENTS, verifySvix } from "@/lib/email/webhook";

const ORDER = ["queued", "sending", "sent", "delivered", "opened", "clicked"];

/** Resend delivery events. Signature-checked; unknown or unsigned requests are refused. */
export async function POST(req: NextRequest) {
  const body = await req.text();
  const ok = await verifySvix(process.env.RESEND_WEBHOOK_SECRET ?? "", {
    id: req.headers.get("svix-id"), timestamp: req.headers.get("svix-timestamp"), signature: req.headers.get("svix-signature"),
  }, body);
  if (!ok) return NextResponse.json({ error: "bad signature" }, { status: 401 });
  const db = adminClient();
  if (!db) return NextResponse.json({ error: "not configured" }, { status: 503 });
  const ev = JSON.parse(body) as { type: string; data?: { email_id?: string; bounce?: { message?: string }; to?: string[] } };
  const type = RESEND_EVENTS[ev.type];
  const providerId = ev.data?.email_id;
  if (!type || !providerId) return NextResponse.json({ ignored: true });
  const { data: row } = await db.from("email_outbox").select("id,status,to_email,to_user").eq("provider_id", providerId).maybeSingle();
  const { error } = await db.from("email_events").insert({ outbox_id: row?.id ?? null, provider_event_id: req.headers.get("svix-id"), type, data: ev.data ?? {} });
  if (error?.code === "23505") return NextResponse.json({ duplicate: true });
  if (row) {
    const terminal = ["bounced", "complained", "failed"].includes(type);
    const forward = ORDER.indexOf(type) > ORDER.indexOf(row.status);
    if (terminal || forward) await db.from("email_outbox").update({ status: type === "delivery_delayed" ? row.status : type, last_error: terminal ? (ev.data?.bounce?.message ?? type).slice(0, 300) : null }).eq("id", row.id);
    if (type === "bounced" || type === "complained") {
      await db.from("email_suppressions").upsert({ email: row.to_email, reason: type === "bounced" ? "bounce" : "complaint" });
      if (type === "complained" && row.to_user) await db.from("marketing_consents").upsert({ user_id: row.to_user, consent: false, source: "complaint", updated_at: new Date().toISOString() });
    }
  }
  return NextResponse.json({ ok: true });
}
