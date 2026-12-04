import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

const TABS = ["", "/proposals", "/proofs", "/calendar", "/pricing", "/landowners", "/screens", "/issues", "/reports", "/reminders", "/import"] as const;
const KEY: Record<string, string> = { "": "tabInventory", "/proposals": "tabProposals", "/proofs": "tabProofs", "/calendar": "tabCalendar", "/pricing": "tabPricing", "/landowners": "tabLandowners", "/screens": "tabScreens", "/issues": "tabIssues", "/reports": "tabReports", "/reminders": "tabReminders", "/import": "tabImport" };

/** Section tabs of the Outdoor module in the Business Center. */
export async function OutdoorTabs({ slug, active, manage, orders = manage }: { slug: string; active: string; manage: boolean; orders?: boolean }) {
  const t = await getTranslations("outdoorBiz");
  // field crew: inventory, calendar, faults (and photos when they may manage orders); money and contracts: managers only
  const tabs = TABS.filter((x) => manage || x === "" || x === "/issues" || x === "/calendar" || ((x === "/proofs" || x === "/proposals") && orders));
  return (
    <nav aria-label={t("title")} className="mb-6 flex gap-2 overflow-x-auto pb-1">
      {tabs.map((x) => (
        <Link key={x} href={`/app/${slug}/outdoor${x}`} aria-current={active === x ? "page" : undefined}
          className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ring-1 ${active === x ? "bg-ink text-paper ring-ink" : "bg-paper ring-line hover:ring-ink"}`}>{t(KEY[x])}</Link>
      ))}
    </nav>
  );
}
