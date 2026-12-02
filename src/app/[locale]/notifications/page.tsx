import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { IconBell, IconGear } from "@/components/ui/icons";
import { buttonClass } from "@/components/ui/button";
import { markNotificationsRead } from "@/lib/actions/email";
import { hasEmailCenter } from "@/lib/data/features";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { robots: { index: false } };

/** In-app notifications created by the same events as the emails. */
export default async function Notifications({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!(await hasEmailCenter())) notFound();
  const user = await requireProfile(locale, "/notifications");
  const t = await getTranslations("notifs");
  const format = await getFormatter();
  const supabase = await createClient();
  const { data } = await supabase.from("notifications").select("id, title, body, link, read_at, created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(100);
  const rows = data ?? [];
  const unread = rows.filter((r) => !r.read_at).length;
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-2xl px-5 pt-6 pb-24 sm:pt-10">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-extrabold">{t("title")}</h1>
          {unread > 0 && <span className="rounded-full bg-tunnel px-2.5 py-0.5 text-sm font-bold text-paper" data-count={unread}>{unread}</span>}
          <Link href="/account/notifications" className={buttonClass("ghost", "sm", "ms-auto")}><IconGear className="size-4" />{t("settings")}</Link>
          {unread > 0 && <form action={async () => { "use server"; await markNotificationsRead(); }}><button className={buttonClass("quiet", "sm")}>{t("markRead")}</button></form>}
        </div>
        {rows.length === 0 ? (
          <p className="mt-8 grid justify-items-center gap-3 rounded-[20px] bg-cream p-8 text-center text-ink-soft"><IconBell className="size-8" />{t("empty")}</p>
        ) : (
          <ul className="mt-6 divide-y divide-line overflow-hidden rounded-[20px] bg-paper ring-1 ring-line" data-testid="notifications">
            {rows.map((r) => {
              const inner = (
                <>
                  <span aria-hidden className={`mt-1.5 size-2.5 shrink-0 rounded-full ${r.read_at ? "bg-transparent" : "bg-tunnel"}`} />
                  <span className="min-w-0 flex-1"><span className={`block ${r.read_at ? "font-medium" : "font-bold"}`}>{r.title}</span>
                    {r.body && <span className="block text-sm text-ink-soft">{r.body}</span>}
                    <span className="block text-xs text-ink-soft">{format.relativeTime(new Date(r.created_at))}</span></span>
                </>
              );
              return <li key={r.id}>{r.link ? <Link href={r.link} className="flex gap-3 p-4 hover:bg-mist">{inner}</Link> : <div className="flex gap-3 p-4">{inner}</div>}</li>;
            })}
          </ul>
        )}
      </main>
    </>
  );
}
