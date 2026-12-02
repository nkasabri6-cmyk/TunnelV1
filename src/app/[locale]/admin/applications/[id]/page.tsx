import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { AssignForm, InviteForms, NoteForm, StatusForm, StatusPill } from "@/components/admin/application-forms";
import { IconArrowBack } from "@/components/ui/icons";
import { getCategoryTree } from "@/lib/data/catalog";
import { localName } from "@/lib/domain/localized";
import { isValidIsraeliId } from "@/lib/domain/validation";
import { getProfile, isStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type App = {
  id: string; business_name: string; contact_name: string; email: string; phone: string; business_types: string[]; category_ids: string[];
  area: string | null; website: string | null; about: string | null; legal_entity: string | null; tax_id: string | null; locale: string;
  status: string; assignee_id: string | null; invites_sent: number; invite_expires_at: string | null; org_id: string | null; created_at: string;
  organizations: { slug: string; name: string; vendor_status: string } | null;
};
type Ev = { id: number; kind: string; body: string | null; data: Record<string, string>; created_at: string; actor: { full_name: string | null; email: string } | null };

export default async function ApplicationDetail({ params }: { params: Promise<{ locale: Locale; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const profile = await getProfile();
  if (!isStaff(profile, ["admin", "support"]) || !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const t = await getTranslations("applications");
  const ts = await getTranslations("sell");
  const tb = await getTranslations("businessTypes");
  const format = await getFormatter();
  const supabase = await createClient();
  const [{ data }, { data: evs }, { data: staff }, tree] = await Promise.all([
    supabase.from("business_applications").select("*, organizations(slug, name, vendor_status)").eq("id", id).maybeSingle(),
    supabase.from("business_application_events").select("id, kind, body, data, created_at, actor:profiles!business_application_events_actor_id_fkey(full_name, email)").eq("application_id", id).order("created_at"),
    supabase.from("profiles").select("id, full_name, email").in("platform_role", ["super_admin", "admin", "support"]).order("full_name"),
    getCategoryTree(),
  ]);
  const a = data as unknown as App | null;
  if (!a) notFound();
  const cat = new Map(tree.map((c) => [c.id, localName(c, locale)]));
  const when = (d: string) => format.dateTime(new Date(d), { dateStyle: "medium", timeStyle: "short" });
  const events = (evs ?? []) as unknown as Ev[];
  const card = "rounded-[20px] bg-paper p-5 ring-1 ring-line";
  return (
    <div className="mx-auto max-w-6xl">
      <Link href="/admin/applications" className="inline-flex items-center gap-1 text-sm font-semibold text-ink-soft hover:text-ink"><IconArrowBack className="size-4" />{t("title")}</Link>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <h1 className="text-[clamp(1.8rem,4vw,2.4rem)] font-extrabold tracking-[-0.01em]">{a.business_name}</h1>
        <StatusPill status={a.status} label={t(`st_${a.status}`)} />
      </div>
      <p className="text-ink-soft">{t("submitted", { date: when(a.created_at) })}</p>
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="grid content-start gap-6">
          <section className={card}>
            <h2 className="mb-3 text-lg font-extrabold">{t("details")}</h2>
            <dl className="grid gap-x-6 gap-y-2.5 text-[0.95rem] sm:grid-cols-[auto_1fr]">
              <dt className="text-ink-soft">{t("contact")}</dt><dd>{a.contact_name}</dd>
              <dt className="text-ink-soft">{t("emailPhone")}</dt><dd dir="ltr" className="text-start">{a.email} · {a.phone}</dd>
              <dt className="text-ink-soft">{ts("businessTypes")}</dt><dd>{a.business_types.map((b) => tb(b)).join(", ")}</dd>
              <dt className="text-ink-soft">{ts("categories")}</dt><dd>{a.category_ids.map((c) => cat.get(c) ?? "—").join(" · ") || "—"}</dd>
              {a.legal_entity && <><dt className="text-ink-soft">{ts("legalEntity")}</dt><dd>{ts(`entity_${a.legal_entity}`)}</dd></>}
              {a.tax_id && <><dt className="text-ink-soft">{ts("taxId")}</dt><dd dir="ltr" className="text-start">{a.tax_id}{isValidIsraeliId(a.tax_id) && <span className="ms-2 text-sm text-ok">✓</span>}</dd></>}
              {a.area && <><dt className="text-ink-soft">{t("area")}</dt><dd>{a.area}</dd></>}
              {a.website && <><dt className="text-ink-soft">{t("website")}</dt><dd dir="ltr" className="text-start"><a href={a.website} target="_blank" rel="noopener noreferrer nofollow" className="text-tunnel underline underline-offset-4">{a.website}</a></dd></>}
              {a.about && <><dt className="text-ink-soft">{t("about")}</dt><dd className="whitespace-pre-line">{a.about}</dd></>}
              {a.organizations && <><dt className="text-ink-soft">{t("workspace")}</dt><dd>{a.organizations.name} · <Link href={`/v/${a.organizations.slug}`} className="text-tunnel underline">/{a.organizations.slug}</Link> · {t(`store_${a.organizations.vendor_status}`)}</dd></>}
            </dl>
          </section>
          <section className={card}>
            <h2 className="mb-3 text-lg font-extrabold">{t("history")}</h2>
            <ol className="grid gap-3">
              {events.map((e) => (
                <li key={e.id} className="grid gap-0.5 border-s-2 border-line ps-3">
                  <span className="text-sm text-ink-soft">{when(e.created_at)} · {e.actor ? (e.actor.full_name ?? e.actor.email) : t("applicant")}</span>
                  <span className="font-semibold">{e.kind === "status" ? t("ev_status", { status: t(`st_${e.data.status}`) }) : t(`ev_${e.kind}`)}</span>
                  {e.body && <span className="whitespace-pre-line">{e.body}</span>}
                </li>
              ))}
            </ol>
            <div className="mt-5 border-t border-line pt-4"><NoteForm app={a.id} /></div>
          </section>
        </div>
        <div className="grid content-start gap-6">
          {a.status !== "joined" && <section className={card}><h2 className="mb-3 text-lg font-extrabold">{t("decision")}</h2><StatusForm app={a.id} current={a.status} /></section>}
          {a.status === "joined" && <section className={card}><h2 className="mb-3 text-lg font-extrabold">{t("decision")}</h2><p className="mb-3 text-ink-soft">{t("joinedBody")}</p><StatusForm app={a.id} current="joined_only_suspend" /></section>}
          <section className={card}><h2 className="mb-3 text-lg font-extrabold">{t("invite")}</h2>
            <InviteForms app={a.id} status={a.status} sent={a.invites_sent} expires={a.invite_expires_at ? when(a.invite_expires_at) : null} />
          </section>
          <section className={card}><AssignForm app={a.id} current={a.assignee_id} staff={(staff ?? []).map((s) => ({ id: s.id, label: s.full_name ?? s.email }))} /></section>
        </div>
      </div>
    </div>
  );
}
