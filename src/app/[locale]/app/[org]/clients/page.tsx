import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { buttonClass } from "@/components/ui/button";
import { Notice, StatusPill } from "@/components/ui/notice";
import { CONTACT_KINDS, LEAD_STAGES } from "@/lib/data/biz";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ClientsNav } from "@/components/client-center/nav";
import { hasClientCenter } from "@/lib/data/features";

type Row = { id: string; kind: string; name: string; company: string | null; email: string | null; phone: string | null; lead_stage: string | null; source: string; tags: string[]; archived: boolean };

export default async function ClientsPage({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ kind?: string; q?: string; archived?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  const t = await getTranslations("biz");
  if (!can("clients.view")) return <Notice tone="warn">{t("noAccess")}</Notice>;
  const sp = await searchParams;
  const kind = (CONTACT_KINDS as readonly string[]).includes(sp.kind ?? "") ? sp.kind! : "client";
  const q = (sp.q ?? "").trim().slice(0, 80);
  const archived = sp.archived === "1";
  const supabase = await createClient();
  let query = supabase.from("contacts").select("id,kind,name,company,email,phone,lead_stage,source,tags,archived")
    .eq("org_id", ws.id).eq("kind", kind).eq("archived", archived).order("updated_at", { ascending: false }).limit(500);
  if (q) query = query.or(`name.ilike.%${q.replace(/[%,()]/g, "")}%,company.ilike.%${q.replace(/[%,()]/g, "")}%,email.ilike.%${q.replace(/[%,()]/g, "")}%`);
  const [{ data }, counts] = await Promise.all([
    query,
    supabase.from("contacts").select("kind").eq("org_id", ws.id).eq("archived", false),
  ]);
  const rows = (data ?? []) as Row[];
  const count = (k: string) => (counts.data ?? []).filter((r) => r.kind === k).length;
  const base = `/app/${ws.slug}/clients`;
  const tab = (on: boolean) => `inline-flex h-10 items-center gap-2 rounded-full px-4 font-semibold ${on ? "bg-tunnel text-paper" : "hover:bg-ink/5"}`;

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="display text-4xl text-tunnel [overflow-wrap:anywhere] sm:text-5xl">{t("clientsTitle")}</h1>
        {can("clients.manage") && <Link href={`${base}/new?kind=${kind}`} className={buttonClass("primary")}>{t("newContact")}</Link>}
      </div>
      <p className="mt-3 max-w-[64ch] text-ink-soft">{t("clientsIntro")}</p>
      {(await hasClientCenter()) && <ClientsNav slug={ws.slug} active="contacts" />}

      <nav className="mt-6 flex flex-wrap gap-2" aria-label={t("kind")}>
        {CONTACT_KINDS.map((k) => (
          <Link key={k} href={`${base}?kind=${k}`} className={tab(k === kind)} aria-current={k === kind ? "page" : undefined}>
            {t(`kinds_${k}`)} <span className="tabular-nums opacity-70">{count(k)}</span>
          </Link>
        ))}
      </nav>

      <form className="mt-5 flex flex-wrap gap-2" role="search">
        <input type="hidden" name="kind" value={kind} />
        <input name="q" defaultValue={q} placeholder={t("searchContacts")} aria-label={t("searchContacts")}
          className="h-11 min-w-0 flex-1 rounded-[var(--radius-field)] border border-line bg-sheet px-3.5 focus:border-tunnel focus:outline-none" />
        <label className="flex items-center gap-2 px-2 text-sm"><input type="checkbox" name="archived" value="1" defaultChecked={archived} className="size-4 accent-tunnel" />{t("showArchived")}</label>
        <button className={buttonClass("quiet")}>{t("search")}</button>
      </form>

      {kind === "lead" && !q && !archived && rows.length > 0 ? (
        <div className="mt-8 grid gap-4 overflow-x-auto pb-2 md:grid-cols-5">
          {LEAD_STAGES.map((s) => {
            const list = rows.filter((r) => (r.lead_stage ?? "new") === s);
            return (
              <section key={s} className="min-w-52 rounded-[var(--radius-panel)] bg-sheet p-3">
                <h2 className="flex justify-between px-1 pb-2 font-extrabold">{t(`stage_${s}`)}<span className="tabular-nums text-ink-soft">{list.length}</span></h2>
                <ul className="grid gap-2">
                  {list.map((r) => (
                    <li key={r.id}><Link href={`${base}/${r.id}`} className="block rounded-[12px] border border-line bg-paper p-3 hover:border-tunnel">
                      <span className="block font-bold">{r.name}</span>{r.company && <span className="text-sm text-ink-soft">{r.company}</span>}
                    </Link></li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      ) : rows.length === 0 ? (
        <div className="mt-10 rounded-[var(--radius-panel)] border border-dashed border-line p-8 text-center">
          <p className="text-ink-soft">{q ? t("noMatches") : t(`empty_${kind}`)}</p>
          {can("clients.manage") && !q && <Link href={`${base}/new?kind=${kind}`} className={`${buttonClass("quiet")} mt-4`}>{t("newContact")}</Link>}
        </div>
      ) : (
        <ul className="mt-6 divide-y divide-line border-y border-line">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`${base}/${r.id}`} className="grid gap-1 py-4 hover:text-tunnel sm:grid-cols-[1.3fr_1fr_auto] sm:items-center sm:gap-6">
                <span><span className="font-bold">{r.name}</span>{r.company && <span className="ms-3 text-ink-soft">{r.company}</span>}</span>
                <span className="truncate text-sm text-ink-soft" dir="ltr">{[r.email, r.phone].filter(Boolean).join("  ")}</span>
                <span className="flex flex-wrap gap-1.5">
                  {r.source === "marketplace" && <StatusPill status="pending">{t("source_marketplace")}</StatusPill>}
                  {r.tags.slice(0, 3).map((tag) => <StatusPill key={tag} status="none">{tag}</StatusPill>)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
