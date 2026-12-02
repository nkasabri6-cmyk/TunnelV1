/** Why the dispatcher would not send right now (null = it may send). Demo always wins. Pure, so it is unit-tested. */
export function blockReason(
  s: { status: string; sending_enabled: boolean } | null,
  demo = process.env.TUNNEL_ENV === "demo",
  hasKey = !!process.env.RESEND_API_KEY,
  hasAdmin = !!process.env.SUPABASE_SECRET_KEY,
) {
  if (demo) return "demo";
  if (!hasAdmin) return "no_service_key";
  if (!hasKey) return "not_configured";
  if (!s || s.status !== "connected") return "not_connected";
  if (!s.sending_enabled) return "sending_disabled";
  return null;
}
