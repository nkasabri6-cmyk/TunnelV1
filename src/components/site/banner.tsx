import { Link } from "@/i18n/navigation";
import { bannersFor, pick } from "@/lib/site-content";

const TONE = {
  cassis: "bg-[#351E28] text-[#D7EFFF]",
  blue: "bg-[#D7EFFF] text-[#351E28]",
  cream: "bg-cream text-ink",
} as const;

/** Banners TUNNEL places from Super Admin (only active ones inside their dates reach here). */
export async function SiteBanners({ placement, categoryId, locale, className = "" }: { placement: "home_top" | "home_mid" | "category"; categoryId?: string; locale: string; className?: string }) {
  const banners = await bannersFor(placement, categoryId);
  if (!banners.length) return null;
  return (
    <div className={`grid gap-3 ${className}`} data-testid={`banners-${placement}`}>
      {banners.map((b) => {
        const title = pick(b.title, locale); const body = pick(b.body, locale); const cta = pick(b.cta, locale);
        return (
          <aside key={b.id} data-banner={b.id} className={`relative overflow-hidden rounded-[24px] px-6 py-6 sm:px-9 sm:py-8 ${TONE[b.tone]}`}>
            <svg aria-hidden viewBox="0 0 400 200" className="pointer-events-none absolute -bottom-10 end-[-2rem] h-48 w-96 opacity-25">
              <path d="M10 190 C 120 40, 280 40, 390 190" fill="none" stroke="currentColor" strokeWidth="14" strokeLinecap="round" />
            </svg>
            <div className="relative flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0 max-w-[60ch]">
                <p className="text-[clamp(1.3rem,3.4vw,1.9rem)] font-extrabold leading-tight [overflow-wrap:anywhere]" dir="auto">{title}</p>
                {body && <p className="mt-1.5 text-[1.02rem] opacity-90" dir="auto">{body}</p>}
              </div>
              {b.href && cta && (
                <Link href={b.href} className={`inline-flex h-11 shrink-0 items-center rounded-full px-5 font-bold ${b.tone === "cassis" ? "bg-[#D7EFFF] text-[#351E28]" : "bg-[#351E28] text-[#D7EFFF]"}`}>{cta}</Link>
              )}
            </div>
          </aside>
        );
      })}
    </div>
  );
}
