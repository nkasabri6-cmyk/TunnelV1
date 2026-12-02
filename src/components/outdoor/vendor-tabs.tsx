import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

const TABS = ["", "/calendar", "/issues", "/reports", "/import"] as const;
const KEY: Record<string, string> = { "": "tabInventory", "/calendar": "tabCalendar", "/issues": "tabIssues", "/reports": "tabReports", "/import": "tabImport" };

/** Section tabs of the Outdoor module in the Business Center. */
export async function OutdoorTabs({ slug, active, manage }: { slug: string; active: string; manage: boolean }) {
  const t = await getTranslations("outdoorBiz");
  const tabs = TABS.filter((x) => manage || x === "" || x === "/issues" || x === "/calendar");
  return (
    <nav aria-label={t("title")} className="mb-6 flex gap-2 overflow-x-auto pb-1">
      {tabs.map((x) => (
        <Link key={x} href={`/app/${slug}/outdoor${x}`} aria-current={active === x ? "page" : undefined}
          className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ring-1 ${active === x ? "bg-ink text-paper ring-ink" : "bg-paper ring-line hover:ring-ink"}`}>{t(KEY[x])}</Link>
      ))}
    </nav>
  );
}
