import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { PreferencesForm } from "@/components/email/user-forms";
import { savePreferences } from "@/lib/actions/email";
import { hasEmailCenter } from "@/lib/data/features";
import { TEMPLATE_META } from "@/lib/email/catalog";
import { getMyWorkspaces, requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { robots: { index: false } };
const CUSTOMER = ["orders", "quotes", "payments", "projects", "outdoor", "reviews", "cart", "messages", "support", "account", "security"];
const BUSINESS = ["business_orders", "business_tasks", "business_reports"];

export default async function NotificationSettings({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!(await hasEmailCenter())) notFound();
  const user = await requireProfile(locale, "/account/notifications");
  const t = await getTranslations("notifs");
  const supabase = await createClient();
  const ws = await getMyWorkspaces();
  const business = ws.some((w) => w.business_types.some((b) => b !== "customer"));
  const [{ data: rows }, { data: consent }] = await Promise.all([
    supabase.from("notification_preferences").select("topic, channel, enabled").eq("user_id", user.id),
    supabase.from("marketing_consents").select("consent").eq("user_id", user.id).maybeSingle(),
  ]);
  const has = (topic: string, ch: string) => (rows ?? []).find((r) => r.topic === topic && r.channel === ch)?.enabled ?? true;
  // a topic counts as essential when every template under it is essential (security, account): email can't be switched off
  const essential = (topic: string) => TEMPLATE_META.filter((m) => m.topic === topic).every((m) => m.essential);
  const topics = [...CUSTOMER, ...(business ? BUSINESS : [])];
  const prefs = topics.map((topic) => ({ topic, email: has(topic, "email"), in_app: has(topic, "in_app"), push: has(topic, "push"), essential: essential(topic) }));
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-2xl px-5 pt-6 pb-24 sm:pt-10">
        <Link href="/account" className="text-sm font-semibold text-tunnel underline">{t("title")}</Link>
        <h1 className="mt-3 text-2xl font-extrabold">{t("prefsTitle")}</h1>
        <p className="mt-1 text-ink-soft">{t("prefsSub")}</p>
        <div className="mt-6"><PreferencesForm action={savePreferences} prefs={prefs} marketing={consent?.consent ?? false} /></div>
      </main>
    </>
  );
}
