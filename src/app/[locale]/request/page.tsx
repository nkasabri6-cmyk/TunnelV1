import { setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { can, getMyWorkspaces, requireProfile } from "@/lib/session";

/** Entry for "request a quote" from public pages: routes to the user's purchasing workspace. */
export default async function RequestEntry({ params, searchParams }: { params: Promise<{ locale: Locale }>; searchParams: Promise<Record<string, string>> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const qs = new URLSearchParams(Object.entries(sp).filter(([k, v]) => ["offering", "vendor", "category"].includes(k) && /^[0-9a-f-]{36}$/.test(v))).toString();
  await requireProfile(locale, `/request?${qs}`);
  const ws = (await getMyWorkspaces()).find((w) => can(w, "orders.purchase"));
  redirect({ href: ws ? `/app/${ws.slug}/requests/new?${qs}` : "/app/new", locale });
}
