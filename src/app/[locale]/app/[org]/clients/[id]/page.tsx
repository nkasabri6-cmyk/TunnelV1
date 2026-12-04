import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { ContactForm, type ContactValues } from "@/components/biz/forms";
import { buttonClass } from "@/components/ui/button";
import { Notice, StatusPill } from "@/components/ui/notice";
import { archiveContact } from "@/lib/actions/biz";
import { shekelFmt } from "@/lib/domain/documents";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ClientTabs } from "@/components/client-center/nav";
import { ClientExtras } from "@/components/client-center/client-extras";
import { hasClientCenter } from "@/lib/data/features";

export default async function ContactPage({ params }: { params: Promise<{ locale: Locale; org: string; id: string }> }) {
  const { locale, org, id } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("biz");
  const format = await getFormatter();
  if (!can("clients.view")) return <Notice tone="warn">{t("noAccess")}</Notice>;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const { data: c } = await supabase.from("contacts").select("*").eq("id", id).eq("org_id", ws.id).maybeSingle();
  if (!c) notFound();
  const [projects, docs, fin] = await Promise.all([
    supabase.from("projects").select("id,title,status,due_date").eq("client_id", id).order("created_at", { ascending: false }),
    supabase.from("biz_documents").select("id,kind,number,status,total,issue_date").eq("client_id", id).order("issue_date", { ascending: false }),
    can("finance.view") ? supabase.from("finance_entries").select("kind,amount").eq("contact_id", id) : Promise.resolve({ data: null }),
  ]);
  const money = (a: number) => shekelFmt(a, locale);
  const income = (fin.data ?? []).filter((f) => f.kind === "income").reduce((s, f) => s + f.amount, 0);
  const expense = (fin.data ?? []).filter((f) => f.kind === "expense").reduce((s, f) => s + f.amount, 0);
  const base = `/app/${ws.slug}`;
  const center = await hasClientCenter();

  return (
    <div className="mx-auto max-w-6xl">
      <Link href={`${base}/clients?kind=${c.kind}`} className="text-sm font-semibold text-tunnel hover:underline">{t("backToContacts")}</Link>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-semibold text-ink-soft">{t(`kind_${c.kind}`)}{c.lead_stage ? ` · ${t(`stage_${c.lead_stage}`)}` : ""}</p>
          <h1 className="display text-4xl text-tunnel [overflow-wrap:anywhere] sm:text-5xl">{c.name}</h1>
          {c.company && <p className="mt-1 text-xl">{c.company}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {can("projects.manage") && <Link href={`${base}/projects/new?client=${c.id}`} className={buttonClass("quiet", "sm")}>{t("newProject")}</Link>}
          {can("orders.manage") && <Link href={`${base}/documents/new?kind=quote&client=${c.id}`} className={buttonClass("quiet", "sm")}>{t("newQuote")}</Link>}
          {can("clients.manage") && (
            <form action={archiveContact}>
              <input type="hidden" name="id" value={c.id} /><input type="hidden" name="archived" value={String(!c.archived)} />
              <button className={buttonClass("ghost", "sm")}>{c.archived ? t("unarchive") : t("archive")}</button>
            </form>
          )}
        </div>
      </div>
      {center && <ClientTabs slug={ws.slug} id={c.id} active="details" />}
      {c.archived && <div className="mt-4"><Notice tone="warn">{t("archivedNotice")}</Notice></div>}

      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_22rem]">
        <section aria-labelledby="edit">
          <h2 id="edit" className="mb-4 text-2xl font-extrabold">{t("details")}</h2>
          {can("clients.manage") ? <ContactForm orgId={ws.id} orgSlug={ws.slug} value={c as ContactValues} /> : (
            <dl className="grid gap-3 sm:grid-cols-2">
              {(["email", "phone", "tax_id", "address"] as const).map((k) => c[k] && (
                <div key={k}><dt className="text-sm text-ink-soft">{t(k === "tax_id" ? "taxId" : k)}</dt><dd dir={k === "address" ? undefined : "ltr"} className="text-start">{c[k]}</dd></div>
              ))}
              {c.notes && <div className="sm:col-span-2"><dt className="text-sm text-ink-soft">{t("notes")}</dt><dd className="whitespace-pre-wrap">{c.notes}</dd></div>}
            </dl>
          )}
        </section>

        <aside className="grid content-start gap-8">
          {fin.data && (
            <section className="rounded-[var(--radius-panel)] bg-tunnel p-5 text-paper">
              <h2 className="font-semibold text-paper/75">{t("withThisContact")}</h2>
              <p className="mt-2 text-3xl font-extrabold tabular-nums">{money(income - expense)}</p>
              <p className="mt-1 text-sm text-paper/75 tabular-nums">{t("incomeShort")} {money(income)} · {t("expenseShort")} {money(expense)}</p>
            </section>
          )}
          <section>
            <h2 className="mb-2 text-lg font-extrabold">{t("projectsTitle")}</h2>
            {(projects.data ?? []).length === 0 ? <p className="text-sm text-ink-soft">{t("noProjectsForContact")}</p> : (
              <ul className="divide-y divide-line border-y border-line">
                {projects.data!.map((p) => (
                  <li key={p.id}><Link href={`${base}/projects/${p.id}`} className="flex items-center justify-between gap-3 py-3 hover:text-tunnel">
                    <span className="font-semibold">{p.title}</span><StatusPill status={p.status === "active" ? "pending" : p.status === "done" ? "approved" : "none"}>{t(`pstatus_${p.status}`)}</StatusPill>
                  </Link></li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <h2 className="mb-2 text-lg font-extrabold">{t("documentsTitle")}</h2>
            {(docs.data ?? []).length === 0 ? <p className="text-sm text-ink-soft">{t("noDocsForContact")}</p> : (
              <ul className="divide-y divide-line border-y border-line">
                {docs.data!.map((d) => (
                  <li key={d.id}><Link href={`${base}/documents/${d.id}`} className="grid grid-cols-[1fr_auto] gap-x-3 py-3 hover:text-tunnel">
                    <span className="font-semibold">{t(`doc_${d.kind}`)} {d.number}</span><span className="tabular-nums">{money(d.total)}</span>
                    <span className="text-sm text-ink-soft">{format.dateTime(new Date(d.issue_date), { dateStyle: "medium" })}</span><span className="text-sm text-ink-soft">{t(`dstatus_${d.status}`)}</span>
                  </Link></li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
      {center && <ClientExtras orgId={ws.id} slug={ws.slug} contactId={c.id} can={can} locale={locale} />}
    </div>
  );
}
