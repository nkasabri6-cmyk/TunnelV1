/**
 * TUNNEL Demo Center switches. The demo is the same code as production, deployed separately with
 * TUNNEL_ENV=demo and its own Supabase project. In production none of the demo routes exist (they 404),
 * and nothing here can reach production data.
 */
export const IS_DEMO = process.env.TUNNEL_ENV === "demo";

/** httpOnly cookie proving the visitor opened the private demo link (holds a hash, never the key). */
export const DEMO_COOKIE = "tunnel_demo";

const enc = new TextEncoder();

async function sha256(s: string) {
  const buf = await crypto.subtle.digest("SHA-256", enc.encode(s));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Value stored in the cookie for the configured access key (null when the demo isn't configured). */
export async function demoPass(): Promise<string | null> {
  const key = process.env.DEMO_ACCESS_KEY ?? "";
  if (!IS_DEMO || key.length < 24) return null;
  return sha256(`tunnel-demo:${key}`);
}

function sameText(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** True when the cookie value proves access. */
export async function hasDemoPass(cookie: string | undefined) {
  const pass = await demoPass();
  return !!pass && !!cookie && sameText(cookie, pass);
}

/** True when the key typed/linked by the visitor is the configured one. */
export async function isDemoKey(key: string | null) {
  const pass = await demoPass();
  return !!pass && !!key && sameText(await sha256(`tunnel-demo:${key}`), pass);
}
