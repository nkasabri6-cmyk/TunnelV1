import "server-only";
import { contentMatches, type AllowedMime } from "@/lib/files/rules";
import { portfolioUrl } from "@/lib/data/portfolio";

const MIME: Record<string, AllowedMime> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

/** Reads the first bytes of each uploaded public image and returns the paths that aren't really a JPEG/PNG/WebP. */
export async function verifyImages(paths: string[]) {
  const bad: string[] = [];
  for (const p of paths) {
    const res = await fetch(portfolioUrl(p), { headers: { Range: "bytes=0-31" }, cache: "no-store", signal: AbortSignal.timeout(15000) }).catch(() => null);
    const head = res && (res.ok || res.status === 206) ? new Uint8Array(await res.arrayBuffer()).slice(0, 32) : new Uint8Array();
    if (!contentMatches(MIME[p.split(".").pop()!], head)) bad.push(p);
  }
  return bad;
}
