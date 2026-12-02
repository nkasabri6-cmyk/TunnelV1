import { Link } from "@/i18n/navigation";
import { Wordmark } from "@/components/brand/logo";
import { LocaleSwitcher } from "@/components/site/locale-switcher";
import { getTranslations } from "next-intl/server";
import { categoryArt } from "@/lib/media";

const BOARD = ["print", "graphic-design", "photography", "signage", "social-media", "video-production"];

/** Sign-in / sign-up frame: white, the form first; on wide screens a quiet mood board of the creative fields TUNNEL covers. */
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("auth");
  return (
    <div className="grid min-h-dvh bg-paper lg:grid-cols-[1fr_1.05fr]">
      <main id="main" className="flex flex-col px-5 py-6 sm:px-12 sm:py-10">
        <div className="flex items-center justify-between">
          <Link href="/" aria-label="TUNNEL" className="text-tunnel"><Wordmark className="h-7 w-auto sm:h-8" /></Link>
          <LocaleSwitcher />
        </div>
        <div className="mx-auto my-auto w-full max-w-[26rem] py-10">{children}</div>
      </main>
      <aside aria-hidden className="relative m-3 hidden overflow-hidden rounded-[28px] bg-cream lg:block">
        <div className="absolute inset-0 grid grid-cols-3 content-center gap-4 p-10 pb-44">
          {BOARD.map((s, i) => (
            <div key={s} className={`grid aspect-square place-items-center rounded-[22px] bg-paper p-5 shadow-[0_10px_30px_-20px_rgb(34_34_34/0.35)] ${i % 2 ? "mt-14" : ""}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={categoryArt(s)} alt="" className="w-full" />
            </div>
          ))}
        </div>
        <div className="absolute inset-x-10 bottom-10 rounded-[20px] bg-paper/92 p-6 backdrop-blur">
          <p className="text-2xl font-extrabold leading-tight">{t("boardTitle")}</p>
          <p className="mt-1 text-ink-soft">{t("boardBody")}</p>
        </div>
      </aside>
    </div>
  );
}
