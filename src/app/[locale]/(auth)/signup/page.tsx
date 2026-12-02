import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { AuthForm } from "@/components/auth/auth-form";
import { IconArrowBack, IconBag, IconChevron, IconStore } from "@/components/ui/icons";
import { getUser } from "@/lib/session";

type P = { params: Promise<{ locale: Locale }>; searchParams: Promise<{ next?: string; error?: string; as?: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: "auth" });
  return { title: t("signupTitle"), robots: { index: false } };
}

/** Open an account: first choose — customer (short sign-up) or business (application, reviewed by TUNNEL). */
export default async function Page({ params, searchParams }: P) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { next, error, as } = await searchParams;
  if (await getUser()) redirect({ href: next?.startsWith("/") && !next.startsWith("//") ? next : "/", locale });
  const t = await getTranslations("auth");
  const qs = next ? `&next=${encodeURIComponent(next)}` : "";

  if (as === "customer") {
    return (
      <>
        <Link href={`/signup${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="inline-flex items-center gap-1 text-sm font-semibold text-ink-soft hover:text-ink"><IconArrowBack className="size-4" />{t("changeType")}</Link>
        <h1 className="mt-3 text-[2.2rem] font-extrabold leading-tight tracking-[-0.01em]">{t("customerTitle")}</h1>
        <p className="mb-7 mt-2 text-ink-soft">{t("customerSub")}</p>
        <AuthForm mode="signup" next={next} initialError={error === "confirmFailed" ? "confirmFailed" : undefined} />
      </>
    );
  }
  const card = "group flex items-start gap-4 rounded-[20px] p-5 ring-1 ring-line transition-shadow hover:shadow-[0_10px_30px_-18px_rgb(34_34_34/0.4)] hover:ring-ink";
  return (
    <>
      <h1 className="text-[2.2rem] font-extrabold leading-tight tracking-[-0.01em]">{t("signupTitle")}</h1>
      <p className="mb-7 mt-2 text-ink-soft">{t("chooseType")}</p>
      <ul className="grid gap-3">
        <li>
          <Link href={`/signup?as=customer${qs}`} className={card}>
            <span className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-mist"><IconBag className="size-6" /></span>
            <span className="min-w-0 flex-1"><span className="block text-lg font-bold">{t("asCustomer")}</span><span className="mt-0.5 block text-ink-soft">{t("asCustomerBody")}</span></span>
            <IconChevron className="mt-3 size-5 shrink-0" />
          </Link>
        </li>
        <li>
          <Link href="/sell" className={card}>
            <span className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-mist"><IconStore className="size-6" /></span>
            <span className="min-w-0 flex-1"><span className="block text-lg font-bold">{t("asBusiness")}</span><span className="mt-0.5 block text-ink-soft">{t("asBusinessBody")}</span></span>
            <IconChevron className="mt-3 size-5 shrink-0" />
          </Link>
        </li>
      </ul>
      <p className="mt-6 text-center text-[0.95rem] text-ink-soft">{t("haveAccount")} <Link href={`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-semibold text-tunnel underline-offset-4 hover:underline">{t("toLoginShort")}</Link></p>
    </>
  );
}
