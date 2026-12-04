import "server-only";
import { cookies } from "next/headers";
import { IS_DEMO } from "@/lib/demo/config";

/**
 * Which brand the page renders. Production stays on the original colours (v1) until Nader approves the switch.
 * The demo shows the new colours (v2: the same logo in Cassis + Cool Blue) by default; /demo/brand flips back to v1 to compare.
 */
export type BrandVersion = "v1" | "v2";

export async function getBrand(): Promise<{ version: BrandVersion }> {
  if (!IS_DEMO) return { version: "v1" };
  const jar = await cookies();
  return { version: jar.get("tunnel-brand")?.value === "v1" ? "v1" : "v2" };
}
