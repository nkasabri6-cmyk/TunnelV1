import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { OutdoorTabs } from "@/components/outdoor/vendor-tabs";
import { IssueForm } from "@/components/outdoor/booking-forms";
import { SubmitButton } from "@/components/ui/submit-button";
import { setIssueStatus } from "@/lib/actions/outdoor";
import { hasOutdoor } from "@/lib/data/features";
import { getProfile, requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Issue = { id: string; kind: string; title: string; note: string | null; status: string; created_at: string; assignee_id: string | null; site: { id: string; code: string; city: string; address: string | null; lat: number | null; lng: number | null } | null; assignee: { full_name: string | null } | null };

/** Maintenance and faults, for managers and the field crew (installers see what is assigned to them first). */
export default async function OutdoorIssues({ params }: { params: Promise<{ locale: Locale; org: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!(await hasOutdoor())) notFound();
  const me = await getProfile();
  const t = await getTranslations("outdoorBiz");
  const format = await getFormatter();
  const supabase = await createClient();
  const [{ data }, { data: sites }, { data: crew }] = await Promise.all([
    supabase.from("outdoor_issues").select("id, kind, title, note, status, created_at, assignee_id, site:outdoor_sites(id, code, city, address, lat, lng), assignee:profiles!outdoor_issues_assignee_id_fkey(full_name)").eq("org_id", ws.id).order("status").order("created_at", { ascending: false }).limit(300),
    supabase.from("outdoor_sites").select("id, code, city").eq("org_id", ws.id).order("code").limit(5000),
    supabase.from("memberships").select("user_id, profiles(full_name, email)").eq("org_id", ws.id),
  ]);
  const list = ((data ?? []) as unknown as Issue[]).sort((a, b) => Number(b.assignee_id === me?.id) - Number(a.assignee_id === me?.id));
  const open = list.filter((i) => i.status !== "resolved");
  const done = list.filter((i) => i.status === "resolved");
  const crewList = ((crew ?? []) as unknown as { user_id: string; profiles: { full_name: string | null; email: string } | null }[]).map((m) => ({ id: m.user_id, name: m.profiles?.full_name ?? m.profiles?.email ?? "" }));
  const Row = ({ i }: { i: Issue }) => (
    <li className="grid gap-2 rounded-[18px] bg-paper p-4 ring-1 ring-line sm:grid-cols-[1fr_auto] sm:items-center" data-testid="issue">
      <div className="min-w-0">
        <p className="font-bold">{i.title}{i.assignee_id === me?.id && <span className="ms-2 rounded-full bg-tunnel-tint px-2 py-0.5 text-xs text-tunnel">{t("mine")}</span>}</p>
        <p className="text-sm text-ink-soft">{t(`ik_${i.kind}`)} · <Link href={`/app/${ws.slug}/outdoor/${i.site?.id}`} className="underline">{i.site?.code}</Link> · {i.site?.address ?? ""} {i.site?.city} · {format.dateTime(new Date(i.created_at), { dateStyle: "medium" })}{i.assignee?.full_name ? ` · ${i.assignee.full_name}` : ""}</p>
        {i.note && <p className="mt-1 text-[0.95rem]">{i.note}</p>}
        {i.site?.lat && <a href={`https://www.google.com/maps/dir/?api=1&destination=${i.site.lat},${i.site.lng}`} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-sm font-semibold text-tunnel">{t("navigate")}</a>}
      </div>
      {i.status !== "resolved" && (
        <div className="flex gap-2">
          {i.status === "open" && <form action={setIssueStatus}><input type="hidden" name="id" value={i.id} /><input type="hidden" name="status" value="in_progress" /><SubmitButton variant="quiet" size="sm">{t("startWork")}</SubmitButton></form>}
          <form action={setIssueStatus}><input type="hidden" name="id" value={i.id} /><input type="hidden" name="status" value="resolved" /><SubmitButton size="sm">{t("resolve")}</SubmitButton></form>
        </div>
      )}
    </li>
  );
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="mb-4 text-[clamp(1.8rem,4vw,2.4rem)] font-extrabold tracking-[-0.01em]">{t("tabIssues")}</h1>
      <OutdoorTabs slug={ws.slug} active="/issues" manage={can("catalog.manage")} />
      <h2 className="mb-3 text-lg font-extrabold">{t("openIssues", { n: open.length })}</h2>
      {open.length === 0 ? <p className="rounded-[18px] bg-cream p-5 text-ink-soft">{t("noIssues")}</p> : <ul className="grid gap-3">{open.map((i) => <Row key={i.id} i={i} />)}</ul>}
      <section className="mt-8 rounded-[20px] bg-paper p-5 ring-1 ring-line">
        <h2 className="mb-3 text-lg font-extrabold">{t("reportIssue")}</h2>
        <IssueForm orgId={ws.id} sites={(sites ?? []).map((s) => ({ id: s.id, label: `${s.code} · ${s.city}` }))} crew={crewList} />
      </section>
      {done.length > 0 && <><h2 className="mb-3 mt-8 text-lg font-extrabold">{t("resolvedIssues")}</h2><ul className="grid gap-3 opacity-80">{done.slice(0, 30).map((i) => <Row key={i.id} i={i} />)}</ul></>}
    </div>
  );
}
