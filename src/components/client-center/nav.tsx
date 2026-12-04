import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

const pill = (on: boolean) => `inline-flex h-9 shrink-0 items-center rounded-full px-4 text-sm font-semibold ${on ? "bg-tunnel text-paper" : "bg-sheet ring-1 ring-line hover:bg-ink/5"}`;

/** Workspace-level tabs: contacts, pipeline, contracts. */
export async function ClientsNav({ slug, active }: { slug: string; active: "contacts" | "pipeline" | "contracts" | "forms" }) {
  const t = await getTranslations("cc");
  const base = `/app/${slug}/clients`;
  const tabs = [["contacts", base], ["pipeline", `${base}/pipeline`], ["contracts", `${base}/contracts`], ["forms", `${base}/forms`]] as const;
  return (
    <nav aria-label={t("clientsNav")} className="mt-5 flex gap-1 overflow-x-auto pb-1" data-testid="clients-nav">
      {tabs.map(([k, href]) => <Link key={k} href={href} aria-current={k === active ? "page" : undefined} className={pill(k === active)}>{t(`nav_${k}`)}</Link>)}
    </nav>
  );
}

/** Tabs inside one client: details, contracts, service plans, monthly report. */
export async function ClientTabs({ slug, id, active }: { slug: string; id: string; active: "details" | "contracts" | "plans" | "report" }) {
  const t = await getTranslations("cc");
  const base = `/app/${slug}/clients/${id}`;
  const tabs = [["details", base], ["contracts", `${base}/contracts`], ["plans", `${base}/plans`], ["report", `${base}/report`]] as const;
  return (
    <nav aria-label={t("clientNav")} className="mt-5 flex gap-1 overflow-x-auto pb-1 print:hidden" data-testid="client-tabs">
      {tabs.map(([k, href]) => <Link key={k} href={href} aria-current={k === active ? "page" : undefined} className={pill(k === active)}>{t(`tab_${k}`)}</Link>)}
    </nav>
  );
}
