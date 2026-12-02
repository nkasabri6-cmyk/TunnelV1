import { Link } from "@/i18n/navigation";
import { CometArc } from "@/components/brand/comet-arc";

/** The search field used across the site: icon, 18px text (no iOS zoom), button inside, never wider than its container. */
export function SearchBar({ action, label, placeholder, cta, defaultValue, size = "lg" }: {
  action: string; label: string; placeholder: string; cta: string; defaultValue?: string; size?: "lg" | "md";
}) {
  const h = size === "lg" ? "h-[3.25rem] sm:h-[3.75rem]" : "h-12";
  return (
    <form action={action} role="search" className="relative w-full">
      <label htmlFor="q" className="sr-only">{label}</label>
      <div className="flex w-full items-center gap-2 rounded-[22px] bg-paper p-2 shadow-[0_22px_50px_-28px_rgb(47_58_181/0.65)] ring-[3px] ring-tunnel transition-shadow focus-within:shadow-[0_0_0_6px_rgb(47_58_181/0.15),0_22px_50px_-28px_rgb(47_58_181/0.65)]">
        <svg aria-hidden viewBox="0 0 24 24" className="ms-2 size-6 shrink-0 text-tunnel sm:ms-3">
          <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.4" />
          <path d="m15.5 15.5 5 5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
        <input id="q" name="q" type="search" required minLength={2} defaultValue={defaultValue} placeholder={placeholder} enterKeyHint="search" autoComplete="off"
          className={`${h} w-0 min-w-0 flex-1 bg-transparent px-1 text-[1.125rem] text-ink placeholder:text-ink-soft/70 focus:outline-none ${size === "lg" ? "sm:text-xl" : ""} [&::-webkit-search-cancel-button]:hidden`} />
        <button className={`${h} shrink-0 rounded-[16px] bg-tunnel px-4 text-base font-bold text-paper transition-colors hover:bg-tunnel-deep focus-visible:outline-offset-[3px] ${size === "lg" ? "sm:px-8 sm:text-lg" : "sm:px-6"}`}>
          {cta}
        </button>
      </div>
    </form>
  );
}

/**
 * The home search: one large field (60px, 18px text so iOS never zooms) with the button inside it.
 * The comet arc is the brand gesture landing on the field; it scales with its container and is never cut.
 */
export function HeroSearch({ action, label, placeholder, cta, quick, quickLabel }: {
  action: string; label: string; placeholder: string; cta: string; quickLabel: string;
  quick: { slug: string; name: string }[];
}) {
  return (
    <div className="relative mt-8 sm:mt-10">
      <CometArc className="pointer-events-none mx-auto mb-[-6px] block h-auto w-full max-w-[1100px] text-tunnel" />
      <SearchBar action={action} label={label} placeholder={placeholder} cta={cta} />
      {quick.length > 0 && (
        <nav aria-label={quickLabel} className="mt-4">
          <ul className="flex flex-wrap gap-2">
            {quick.map((q) => (
              <li key={q.slug}>
                <Link href={`/c/${q.slug}`} className="inline-flex h-10 items-center rounded-full border border-line bg-sheet px-4 text-[0.95rem] font-semibold text-ink transition-colors hover:border-tunnel hover:text-tunnel">
                  {q.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
