import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { INTEGRATIONS, pill, type Status } from "@/lib/integrations/catalog";
import { hasAiConnections } from "@/lib/data/features";
import { requireStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

/** Super Admin: platform-level connections and their real state. */
export default async function PlatformIntegrations({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireStaff(locale);
  if (!(await hasAiConnections())) notFound();
  const [t, format] = await Promise.all([getTranslations("integrations"), getFormatter()]);
  const supabase = await createClient();
  const [{ data: es }, { count: aiOrgs }] = await Promise.all([
    supabase.from("email_settings").select("status, last_test_at, last_error, sending_enabled").maybeSingle(),
    supabase.from("api_tokens").select("org_id", { count: "exact", head: true }).is("revoked_at", null).not("last_used_at", "is", null),
  ]);
  const email = es as { status: string; last_test_at: string | null; last_error: string | null; sending_enabled: boolean } | null;
  const rows: { key: string; status: Status; note?: string; href?: string }[] = [
    { key: "email", status: email?.status === "connected" ? "connected" : email?.status === "failed" ? "failed" : "not_connected",
      note: email?.last_test_at ? `${t("lastSuccess")}: ${format.dateTime(new Date(email.last_test_at), { dateStyle: "short", timeStyle: "short" })}` : undefined, href: "/admin/email?tab=settings" },
    { key: "payments", status: "not_connected", note: t("paymentsAdmin") },
    { key: "maps", status: "builtin" },
    { key: "claude", status: (aiOrgs ?? 0) > 0 ? "connected" : "not_connected", note: `${t("aiWorkspaces")}: ${aiOrgs ?? 0}` },
    ...INTEGRATIONS.filter((i) => i.availability === "planned").map((i) => ({ key: i.key, status: "unavailable" as Status })),
  ];
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="display text-5xl text-tunnel">{t("adminTitle")}</h1>
      <p className="mt-2 max-w-[65ch] text-ink-soft">{t("adminSub")}</p>
      <ul className="mt-6 grid gap-3" data-testid="platform-integrations">
        {rows.map((r) => (
          <li key={r.key} className="grid gap-1 rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line" data-integration={r.key}>
            <p className="flex flex-wrap items-center gap-3"><b className="text-lg">{r.key === "claude" ? `${t("n_claude")} / ${t("n_chatgpt")}` : t(`n_${r.key}`)}</b>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${pill[r.status]}`} data-status={r.status}>{t(`st_${r.status}`)}</span>
              {r.href && <Link href={r.href} className="ms-auto text-sm font-semibold text-tunnel underline">{t("toEmail")}</Link>}</p>
            <p className="text-sm text-ink-soft">{t(`w_${r.key}`)}</p>
            {r.note && <p className="text-sm">{r.note}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
