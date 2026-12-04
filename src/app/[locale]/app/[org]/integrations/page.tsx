import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { INTEGRATIONS, pill } from "@/lib/integrations/catalog";
import { workspaceStatuses } from "@/lib/integrations/status";
import { hasAiConnections } from "@/lib/data/features";
import { requireWorkspace } from "@/lib/session";


/** Integration Center: what can be connected, what it gives, and the real state of each connection. */
export default async function Integrations({ params }: { params: Promise<{ locale: Locale; org: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  const ai = await hasAiConnections();
  if (!can("integrations.manage") || !ai) notFound();
  const t = await getTranslations("integrations");
  const st = await workspaceStatuses(ws.id, ai);
  const groups = ["ai", "money", "comms", "operations"] as const;
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="display text-5xl text-tunnel">{t("title")}</h1>
      <p className="mt-2 max-w-[65ch] text-ink-soft">{t("sub")}</p>
      {groups.map((g) => (
        <section key={g} className="mt-8" aria-labelledby={`g-${g}`}>
          <h2 id={`g-${g}`} className="text-lg font-extrabold">{t(`g_${g}`)}</h2>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {INTEGRATIONS.filter((i) => i.group === g).map((i) => (
              <li key={i.key}>
                <Link href={`/app/${ws.slug}/integrations/${i.key}`} className="grid h-full gap-2 rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line hover:ring-ink" data-integration={i.key}>
                  <span className="flex flex-wrap items-start justify-between gap-2"><b className="text-lg">{t(`n_${i.key}`)}</b>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${pill[st[i.key].status]}`} data-status={st[i.key].status}>
                      {i.availability === "platform" && st[i.key].status === "unavailable" ? t("av_platform") : t(`st_${st[i.key].status}`)}</span></span>
                  <span className="text-sm text-ink-soft">{t(`w_${i.key}`)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
