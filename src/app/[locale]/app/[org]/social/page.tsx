import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { TextField } from "@/components/ui/field";
import { SocialForm } from "@/components/social-center/forms";
import { deleteAccount, saveAccount } from "@/lib/actions/social-center";
import { hasSocialCenter } from "@/lib/data/features";
import { NETWORKS, pillFor } from "@/lib/social";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Post = { id: string; title: string; status: string; networks: string[]; scheduled_at: string | null; client_id: string | null; format: string };
type Account = { id: string; network: string; handle: string; profile_url: string | null; status: string; client_id: string | null };
const TABS = ["calendar", "posts", "accounts", "reports"] as const;

/** Marketing & Social center: calendar, posts, accounts and reports for every brand the workspace runs. */
export default async function Social({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ tab?: string; m?: string; c?: string; from?: string; to?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!(can("social.view") || can("social.publish")) || !(await hasSocialCenter())) notFound();
  const sp = await searchParams;
  const tab = (TABS as readonly string[]).includes(sp.tab ?? "") ? sp.tab! : "calendar";
  const [t, format] = await Promise.all([getTranslations("sc"), getFormatter()]);
  const supabase = await createClient();
  const { data: cl } = await supabase.from("contacts").select("id, name").eq("org_id", ws.id).eq("kind", "client").order("name").limit(200);
  const clients = (cl ?? []) as { id: string; name: string }[];
  const cname = new Map(clients.map((c) => [c.id, c.name]));
  const client = clients.some((c) => c.id === sp.c) ? sp.c! : "";
  const base = `/app/${ws.slug}/social`;
  const q = (extra: Record<string, string>) => `${base}?${new URLSearchParams({ tab, ...(client ? { c: client } : {}), ...extra })}`;
  const publish = can("social.publish");
  let body: React.ReactNode = null;

  if (tab === "calendar" || tab === "posts") {
    let query = supabase.from("social_posts").select("id, title, status, networks, scheduled_at, client_id, format").eq("org_id", ws.id);
    if (client) query = query.eq("client_id", client);
    const now = new Date();
    const [y, mo] = (sp.m && /^\d{4}-\d{2}$/.test(sp.m) ? sp.m : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`).split("-").map(Number);
    const first = new Date(Date.UTC(y, mo - 1, 1));
    const last = new Date(Date.UTC(y, mo, 0));
    if (tab === "calendar") query = query.or(`scheduled_at.is.null,and(scheduled_at.gte.${new Date(Date.UTC(y, mo - 1, -6)).toISOString()},scheduled_at.lte.${new Date(Date.UTC(y, mo, 7)).toISOString()})`);
    const { data } = await query.neq("status", tab === "calendar" ? "archived" : "__").order("scheduled_at", { ascending: true, nullsFirst: false }).limit(400);
    const posts = (data ?? []) as Post[];
    const chip = (p: Post) => (
      <Link key={p.id} href={`${base}/post/${p.id}`} className={`block truncate rounded-[8px] px-1.5 py-1 text-xs font-semibold ${pillFor[p.status]}`} data-post={p.title}>
        {p.scheduled_at ? `${format.dateTime(new Date(p.scheduled_at), { hour: "2-digit", minute: "2-digit" })} ` : ""}{p.title}
      </Link>
    );
    if (posts.length === 0 && tab === "posts") body = <EmptyState title={t("noPosts")} body={t("noPostsBody")} action={publish ? <Link href={`${base}/post/new`} className={buttonClass("primary")}>{t("newPost")}</Link> : undefined} />;
    else if (tab === "posts") {
      body = (
        <ul className="grid gap-2" data-testid="post-list">
          {posts.map((p) => (
            <li key={p.id}>
              <Link href={`${base}/post/${p.id}`} className="grid gap-1 rounded-[var(--radius-panel)] bg-sheet p-4 ring-1 ring-line hover:ring-ink sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <span className="min-w-0"><b className="block truncate">{p.title}</b>
                  <span className="text-sm text-ink-soft">{p.client_id ? cname.get(p.client_id) : t("ownBrand")} · {p.networks.map((n) => t(`n_${n}`)).join(", ") || "—"} · {p.scheduled_at ? format.dateTime(new Date(p.scheduled_at), { dateStyle: "medium", timeStyle: "short" }) : t("unscheduled")}</span></span>
                <span className={`justify-self-start rounded-full px-2.5 py-0.5 text-xs font-semibold ${pillFor[p.status]}`}>{t(`st_${p.status}`)}</span>
              </Link>
            </li>
          ))}
        </ul>
      );
    } else {
      // month grid, weeks start Sunday
      const start = new Date(first); start.setUTCDate(1 - first.getUTCDay());
      const days = Array.from({ length: Math.ceil((first.getUTCDay() + last.getUTCDate()) / 7) * 7 }, (_, i) => { const d = new Date(start); d.setUTCDate(start.getUTCDate() + i); return d; });
      const key = (d: Date) => d.toISOString().slice(0, 10);
      const byDay = new Map<string, Post[]>();
      for (const p of posts.filter((x) => x.scheduled_at)) { const k = key(new Date(p.scheduled_at!)); byDay.set(k, [...(byDay.get(k) ?? []), p]); }
      const prevM = new Date(Date.UTC(y, mo - 2, 1)).toISOString().slice(0, 7); const nextM = new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 7);
      const todayK = key(new Date());
      const unscheduled = posts.filter((p) => !p.scheduled_at);
      body = (
        <div className="grid gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <Link href={q({ m: prevM })} className={buttonClass("quiet", "sm")}>{t("prev")}</Link>
            <h2 className="min-w-40 text-center text-lg font-extrabold">{format.dateTime(first, { month: "long", year: "numeric", timeZone: "UTC" })}</h2>
            <Link href={q({ m: nextM })} className={buttonClass("quiet", "sm")}>{t("next")}</Link>
            <Link href={q({})} className="text-sm font-semibold text-tunnel underline">{t("today")}</Link>
          </div>
          <div className="overflow-x-auto">
            <div className="grid min-w-[700px] grid-cols-7 gap-px overflow-hidden rounded-[16px] bg-line ring-1 ring-line" data-testid="calendar">
              {days.slice(0, 7).map((d) => <div key={`h${key(d)}`} className="bg-cream px-2 py-1.5 text-xs font-semibold text-ink-soft">{format.dateTime(d, { weekday: "short", timeZone: "UTC" })}</div>)}
              {days.map((d) => (
                <div key={key(d)} className={`min-h-24 p-1.5 ${d.getUTCMonth() !== mo - 1 ? "bg-mist/60 text-ink-soft" : "bg-paper"}`} data-day={key(d)}>
                  <p className={`mb-1 text-xs font-bold ${key(d) === todayK ? "inline-grid size-6 place-items-center rounded-full bg-tunnel text-paper" : ""}`}>{d.getUTCDate()}</p>
                  <div className="grid gap-1">{(byDay.get(key(d)) ?? []).map(chip)}</div>
                </div>
              ))}
            </div>
          </div>
          {unscheduled.length > 0 && (<section><h3 className="text-sm font-bold">{t("unscheduled")}</h3><div className="mt-2 flex flex-wrap gap-2">{unscheduled.map(chip)}</div></section>)}
        </div>
      );
    }
  } else if (tab === "accounts") {
    const { data } = await supabase.from("social_accounts").select("id, network, handle, profile_url, status, client_id").eq("org_id", ws.id).order("network");
    const accts = (data ?? []) as Account[];
    body = (
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] [&>*]:min-w-0">
        <section className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line" data-testid="accounts">
          <h2 className="text-lg font-bold">{t("accounts")}</h2>
          <p className="mt-1 text-sm text-ink-soft">{t("accountsHint")}</p>
          {accts.length === 0 ? <p className="mt-3 text-ink-soft">{t("noAccounts")}</p> : (
            <ul className="mt-3 divide-y divide-line">
              {accts.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 text-sm">
                  <span aria-hidden className="size-2.5 rounded-full" style={{ background: NETWORKS.find((n) => n.key === a.network)?.color }} />
                  <b>{t(`n_${a.network}`)}</b>
                  {a.profile_url ? <a href={a.profile_url} target="_blank" rel="noopener noreferrer" className="text-tunnel underline" dir="ltr">@{a.handle}</a> : <span dir="ltr">@{a.handle}</span>}
                  <span className="text-ink-soft">{a.client_id ? cname.get(a.client_id) : t("ownBrand")}</span>
                  <span className={`ms-auto rounded-full px-2.5 py-0.5 text-xs font-semibold ${a.status === "connected" ? "bg-ok/12 text-ok" : "bg-ink/6 text-ink-soft"}`} data-status={a.status}>{t(`a_${a.status}`)}</span>
                  {publish && <SocialForm action={deleteAccount} submit={t("remove")} variant="ghost" size="sm" className="flex"><input type="hidden" name="id" value={a.id} /></SocialForm>}
                </li>
              ))}
            </ul>
          )}
        </section>
        {publish && (
          <section className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line">
            <h2 className="text-lg font-bold">{t("addAccount")}</h2>
            <SocialForm action={saveAccount} submit={t("addAccount")} className="mt-3 grid gap-3" testId="account-form">
              <input type="hidden" name="org" value={ws.id} />
              <label className="grid gap-1.5 text-sm font-semibold">{t("network")}<select name="network" className="h-11 rounded-[var(--radius-field)] border border-line bg-paper px-3 font-normal">{NETWORKS.map((n) => <option key={n.key} value={n.key}>{t(`n_${n.key}`)}</option>)}</select></label>
              <TextField name="handle" label={t("handle")} required maxLength={80} dir="ltr" />
              <TextField name="url" type="url" label={t("profileUrl")} dir="ltr" placeholder="https://" />
              <label className="grid gap-1.5 text-sm font-semibold">{t("client")}<select name="client" className="h-11 rounded-[var(--radius-field)] border border-line bg-paper px-3 font-normal"><option value="">{t("ownBrand")}</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            </SocialForm>
            <Link href={`/app/${ws.slug}/integrations/social`} className="mt-4 inline-block text-sm font-semibold text-tunnel underline">{(await getTranslations("integrations"))("n_social")}</Link>
          </section>
        )}
      </div>
    );
  } else {
    const today = new Date().toISOString().slice(0, 10);
    const from = /^\d{4}-\d{2}-\d{2}$/.test(sp.from ?? "") ? sp.from! : new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    const to = /^\d{4}-\d{2}-\d{2}$/.test(sp.to ?? "") ? sp.to! : today;
    const { data } = await supabase.rpc("social_report", { p_org: ws.id, p_from: from, p_to: to, p_client: client || null });
    const r = data as { posts: number; published_slots: number; with_results: number; by_network: Record<string, number | string | boolean | null>[]; top: { title: string; network: string; engagement: number; reach: number | null }[] } | null;
    const M = ["reach", "impressions", "likes", "comments", "shares", "saves", "clicks", "video_views"];
    body = (
      <div className="grid gap-6" data-testid="report">
        <form className="flex flex-wrap items-end gap-3 print:hidden">
          <input type="hidden" name="tab" value="reports" />{client && <input type="hidden" name="c" value={client} />}
          <TextField name="from" type="date" label={t("from")} defaultValue={from} />
          <TextField name="to" type="date" label={t("to")} defaultValue={to} />
          <button className={buttonClass("quiet")}>{t("show")}</button>
        </form>
        <dl className="grid grid-cols-3 gap-3">
          {([["r_posts", r?.posts ?? 0], ["r_slots", r?.published_slots ?? 0], ["r_with", r?.with_results ?? 0]] as const).map(([k, v]) => (
            <div key={k} className="rounded-[var(--radius-panel)] bg-sheet p-4 ring-1 ring-line"><dt className="text-sm text-ink-soft">{t(k)}</dt><dd className="tn-num text-3xl font-extrabold">{v}</dd></div>
          ))}
        </dl>
        {!r?.by_network.length ? <p className="text-ink-soft">{t("noResults")}</p> : (
          <div className="overflow-x-auto rounded-[var(--radius-panel)] bg-sheet p-4 ring-1 ring-line">
            <table className="w-full min-w-[640px] text-sm">
              <thead><tr className="text-ink-soft"><th className="py-2 text-start">{t("network")}</th>{M.map((m) => <th key={m} className="py-2 text-start">{t(`m_${m}`)}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">
                {r.by_network.map((row) => (
                  <tr key={String(row.network)}><td className="py-2 font-semibold">{t(`n_${row.network}`)}{row.manual ? <span className="ms-1 text-xs font-normal text-ink-soft">({t("manual")})</span> : null}</td>
                    {M.map((m) => <td key={m} className="tn-num">{row[m] == null ? "—" : Number(row[m]).toLocaleString(locale)}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!!r?.top.length && (
          <section><h2 className="text-lg font-bold">{t("topPosts")}</h2>
            <ol className="mt-2 grid gap-1 text-sm">{r.top.map((x, i) => <li key={i}>{i + 1}. <b>{x.title}</b> · {t(`n_${x.network}`)} · {t("engagement")}: <span className="tn-num">{x.engagement.toLocaleString(locale)}</span></li>)}</ol></section>
        )}
        <p className="text-xs text-ink-soft">{t("resultsHint")}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto min-w-0 max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="display text-5xl text-tunnel">{t("title")}</h1><p className="mt-2 max-w-[60ch] text-ink-soft">{t("sub")}</p></div>
        {publish && <Link href={`${base}/post/new${client ? `?c=${client}` : ""}`} className={buttonClass("primary")}>{t("newPost")}</Link>}
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-2 print:hidden">
        {TABS.map((k) => <Link key={k} href={`${base}?${new URLSearchParams({ tab: k, ...(client ? { c: client } : {}) })}`} aria-current={tab === k ? "page" : undefined}
          className={`rounded-full px-4 py-2 text-sm font-semibold ring-1 ${tab === k ? "bg-ink text-paper ring-ink" : "ring-line hover:ring-ink"}`}>{t(`tab_${k}`)}</Link>)}
        {clients.length > 0 && (
          <form className="ms-auto"><input type="hidden" name="tab" value={tab} />
            <select name="c" defaultValue={client} aria-label={t("client")} className="h-10 rounded-full border border-line bg-sheet px-3 text-sm">
              <option value="">{t("allClients")}</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            <button className="ms-2 text-sm font-semibold text-tunnel underline">{t("show")}</button>
          </form>
        )}
      </div>
      <div className="mt-6">{body}</div>
    </div>
  );
}
