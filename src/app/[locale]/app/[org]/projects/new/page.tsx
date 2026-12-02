import { israelToday } from "@/lib/domain/dates";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { ProjectForm } from "@/components/biz/forms";
import { Notice } from "@/components/ui/notice";
import { contactLabel, getContactOptions, getMembers } from "@/lib/data/biz";
import { requireWorkspace } from "@/lib/session";

export default async function NewProjectPage({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ client?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { profile, ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("biz");
  if (!can("projects.manage")) return <Notice tone="warn">{t("noAccess")}</Notice>;
  const [clients, members] = await Promise.all([can("clients.view") ? getContactOptions(ws.id, ["client", "lead"]) : [], getMembers(ws.id)]);
  const client = (await searchParams).client;
  return (
    <div className="mx-auto max-w-3xl">
      <Link href={`/app/${ws.slug}/projects`} className="text-sm font-semibold text-tunnel hover:underline">{t("backToProjects")}</Link>
      <h1 className="display mt-3 text-4xl text-tunnel">{t("newProject")}</h1>
      <div className="mt-8">
        <ProjectForm orgId={ws.id} orgSlug={ws.slug} clients={clients.map((c) => ({ id: c.id, label: contactLabel(c) }))} members={members.map((m) => ({ id: m.id, label: m.name }))}
          value={{ title: "", description: null, client_id: clients.some((c) => c.id === client) ? client! : null, status: "active", start_date: israelToday(), due_date: null, budget: null, manager_id: profile.id }} />
      </div>
    </div>
  );
}
