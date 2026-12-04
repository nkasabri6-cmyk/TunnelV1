"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { IS_DEMO } from "@/lib/demo/config";

/** Demo only: flip between the original brand and the new direction, . */
export async function setBrand(f: FormData) {
  if (!IS_DEMO) return;
  const jar = await cookies();
  const v = f.get("version");
  const opts = { path: "/", maxAge: 60 * 60 * 24 * 90, sameSite: "lax" as const, httpOnly: false };
  if (v === "v1" || v === "v2") jar.set("tunnel-brand", v, opts);
  revalidatePath("/", "layout");
}
