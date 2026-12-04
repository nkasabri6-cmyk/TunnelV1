import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { HelpList } from "@/components/help/help-list";
import { SiteFooter } from "@/components/site/footer";
import { SiteHeader } from "@/components/site/header";
import { buttonClass } from "@/components/ui/button";
import { getMyWorkspaces, getUser } from "@/lib/session";

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "help" });
  return { title: `${t("title")} · TUNNEL`, description: t("lead") };
}

/** Help center: how ordering works, files, money, businesses, account — and a way to reach a person. */
export default async function Help({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("help");
  const user = await getUser();
  const ws = user ? (await getMyWorkspaces())[0] : null;
  const articles = t.raw("articles") as { group: string; id: string; q: string; a: string }[];
  return (
    <>
      <SiteHeader />
      <main id="main">
        <section className="bg-[#351E28] text-[#D7EFFF]">
          <div className="mx-auto max-w-[1000px] px-5 pb-14 pt-14 sm:px-8">
            <h1 className="text-[clamp(2.2rem,6vw,3.6rem)] font-extrabold tracking-[-0.02em]">{t("title")}</h1>
            <p className="mt-3 max-w-[56ch] text-lg opacity-90">{t("lead")}</p>
          </div>
        </section>
        <div className="mx-auto grid max-w-[1000px] gap-12 px-5 py-12 sm:px-8">
          <HelpList articles={articles} groups={["ordering", "files", "money", "business", "account"]} />
          <aside className="rounded-[24px] bg-[#D7EFFF] p-6 text-[#351E28] sm:p-8" data-testid="help-contact">
            <h2 className="text-2xl font-extrabold">{t("contactTitle")}</h2>
            <p className="mt-2 max-w-[56ch]">{ws ? t("contactSignedIn") : t("contactSignedOut")}</p>
            <Link href={ws ? `/app/${ws.slug}/support/new` : "/login?next=/help"} className={`${buttonClass("primary")} mt-5`}>{ws ? t("openTicket") : t("signIn")}</Link>
          </aside>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
