import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { buttonClass } from "@/components/ui/button";
import { Wordmark } from "@/components/brand/logo";

export default async function NotFound() {
  const t = await getTranslations("errors");
  return (
    <main className="mx-auto grid min-h-dvh max-w-xl content-center gap-6 px-6 py-24">
      <Wordmark className="h-10 w-auto self-start text-tunnel" />
      <h1 className="display text-5xl">{t("notFoundTitle")}</h1>
      <p className="text-lg text-ink-soft">{t("notFoundBody")}</p>
      <Link href="/" className={buttonClass("primary", "md", "justify-self-start")}>{t("home")}</Link>
    </main>
  );
}
