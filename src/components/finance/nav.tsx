import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

const TABS = ["overview", "receivables", "bills", "recurring", "budget", "cashflow", "reports"] as const;
export type FinTab = (typeof TABS)[number];

/** Section tabs of the finance center. */
export async function FinanceNav({ slug, active }: { slug: string; active: FinTab }) {
  const t = await getTranslations("fin");
  const base = `/app/${slug}/finance`;
  return (
    <nav aria-label={t("navLabel")} className="-mx-1 mt-5 flex gap-1 overflow-x-auto px-1 pb-1" data-testid="finance-nav">
      {TABS.map((k) => (
        <Link key={k} href={k === "overview" ? base : `${base}/${k}`} aria-current={k === active ? "page" : undefined}
          className={`inline-flex h-9 shrink-0 items-center rounded-full px-4 text-sm font-semibold ${k === active ? "bg-tunnel text-paper" : "bg-sheet ring-1 ring-line hover:bg-ink/5"}`}>
          {t(`tab_${k}`)}
        </Link>
      ))}
    </nav>
  );
}
