/** Signed one-click unsubscribe links (HMAC-SHA256 with EMAIL_LINK_SECRET). No secret → no link (marketing can't be sent). */
const enc = new TextEncoder();

async function hmac(secret: string, msg: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(msg)));
  return Array.from(sig.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function unsubscribeToken(userId: string, secret = process.env.EMAIL_LINK_SECRET ?? "") {
  if (secret.length < 24) return null;
  return hmac(secret, `unsubscribe:${userId}`);
}

export async function unsubscribeUrl(siteUrl: string, userId: string | null, secret = process.env.EMAIL_LINK_SECRET ?? "") {
  if (!userId) return null;
  const t = await unsubscribeToken(userId, secret);
  return t ? `${siteUrl}/unsubscribe?u=${userId}&t=${t}` : null;
}

export async function checkUnsubscribe(userId: string, token: string, secret = process.env.EMAIL_LINK_SECRET ?? "") {
  const t = await unsubscribeToken(userId, secret);
  if (!t || t.length !== token.length) return false;
  let d = 0;
  for (let i = 0; i < t.length; i++) d |= t.charCodeAt(i) ^ token.charCodeAt(i);
  return d === 0;
}
