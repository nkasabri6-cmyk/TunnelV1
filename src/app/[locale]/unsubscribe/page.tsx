import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { Notice } from "@/components/ui/notice";
import { buttonClass } from "@/components/ui/button";
import { unsubscribe } from "@/lib/actions/email";
import { checkUnsubscribe } from "@/lib/email/links";
import { redirect } from "@/i18n/navigation";

export const metadata: Metadata = { robots: { index: false } };

/** Signed link from a marketing email. A button (not the visit itself) unsubscribes, so link scanners can't do it by accident. */
export default async function Unsubscribe({ params, searchParams }: { params: Promise<{ locale: Locale }>; searchParams: Promise<{ u?: string; t?: string; done?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { u = "", t: tok = "", done } = await searchParams;
  const t = await getTranslations("notifs");
  const valid = /^[0-9a-f-]{36}$/.test(u) && (await checkUnsubscribe(u, tok));
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto grid max-w-md gap-4 px-5 pt-12 pb-24">
        <h1 className="text-2xl font-extrabold">{t("unsubTitle")}</h1>
        {done ? <Notice tone="ok">{t("unsubDone")}</Notice> : !valid ? <Notice tone="warn">{t("unsubInvalid")}</Notice> : (
          <>
            <p className="text-ink-soft">{t("unsubBody")}</p>
            <form action={async () => {
              "use server";
              if (await unsubscribe(u, tok)) redirect({ href: `/unsubscribe?done=1`, locale });
            }}><button className={buttonClass("primary", "lg")}>{t("unsubButton")}</button></form>
          </>
        )}
      </main>
    </>
  );
}
