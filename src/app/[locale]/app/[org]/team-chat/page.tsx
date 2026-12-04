import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { FileName } from "@/components/files/file-name";
import { FileUploader } from "@/components/files/file-uploader";
import { LiveRefresh } from "@/components/social/live-refresh";
import { ChatForm, TeamComposer } from "@/components/team-chat/forms";
import { createTeamChannel } from "@/lib/actions/team-chat";
import { hasTeamChat } from "@/lib/data/features";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Channel = { id: string; kind: "general" | "topic" | "project"; name: string; project_id: string | null; last_message_at: string; unread: number };
type Msg = { id: string; sender_id: string; body: string | null; created_at: string; file_id: string | null; file_assets: { id: string; name: string; mime: string } | null };

/** Internal chat for the people of one workspace: a general channel, topic channels and one channel per project. */
export default async function TeamChat({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ c?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { profile, ws, can } = await requireWorkspace(locale, org);
  if (!(await hasTeamChat())) notFound();
  const t = await getTranslations("teamChat");
  const format = await getFormatter();
  const supabase = await createClient();
  const { data: general } = await supabase.rpc("team_general_channel", { p_org: ws.id });
  const { data: chs } = await supabase.rpc("team_channels_for", { p_org: ws.id });
  const channels = (chs ?? []) as Channel[];
  const want = (await searchParams).c;
  const cur = channels.find((c) => c.id === want) ?? channels.find((c) => c.id === general) ?? channels[0];
  if (!cur) notFound();
  const [{ data: md }, { data: mem }] = await Promise.all([
    supabase.from("team_messages").select("id,sender_id,body,created_at,file_id,file_assets(id,name,mime)").eq("channel_id", cur.id).order("created_at", { ascending: false }).limit(200),
    supabase.from("memberships").select("user_id,profiles(full_name,email)").eq("org_id", ws.id),
  ]);
  await supabase.rpc("mark_team_channel_read", { p_channel: cur.id });
  const msgs = ((md ?? []) as unknown as Msg[]).reverse();
  const who = new Map(((mem ?? []) as unknown as { user_id: string; profiles: { full_name: string | null; email: string } | null }[]).map((m) => [m.user_id, m.profiles?.full_name || m.profiles?.email || "—"]));
  const label = (c: Channel) => (c.kind === "general" ? t("general") : c.name);
  const canCreate = can("members.manage") || can("projects.manage");
  const groups: { key: string; items: Channel[] }[] = [
    { key: "channels", items: channels.filter((c) => c.kind !== "project") },
    { key: "projects", items: channels.filter((c) => c.kind === "project") },
  ];
  return (
    <div className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-[17rem_minmax(0,1fr)] [&>*]:min-w-0">
      <aside className="grid content-start gap-5">
        <h1 className="text-3xl font-extrabold">{t("title")}</h1>
        {groups.filter((g) => g.items.length).map((g) => (
          <nav key={g.key} aria-label={t(g.key)}>
            <h2 className="text-sm font-bold text-ink-soft">{t(g.key)}</h2>
            <ul className="mt-2 grid gap-1" data-testid={`channels-${g.key}`}>
              {g.items.map((c) => (
                <li key={c.id}>
                  <Link href={`/app/${ws.slug}/team-chat?c=${c.id}`} aria-current={c.id === cur.id ? "page" : undefined}
                    className={`flex items-center justify-between gap-2 rounded-[12px] px-3 py-2 font-semibold ${c.id === cur.id ? "bg-ink text-paper" : "hover:bg-mist"}`}>
                    <span className="min-w-0 truncate"># {label(c)}</span>
                    {c.unread > 0 && c.id !== cur.id && <span className="rounded-full bg-wine px-2 text-xs text-paper" data-unread={c.unread}>{c.unread}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
        {canCreate && (
          <details className="rounded-[16px] bg-sheet p-3 ring-1 ring-line" data-testid="new-channel">
            <summary className="cursor-pointer text-sm font-semibold">{t("newChannel")}</summary>
            <div className="mt-2"><ChatForm action={createTeamChannel} submit={t("create")}>
              <input type="hidden" name="org" value={ws.id} /><input type="hidden" name="slug" value={ws.slug} />
              <input name="name" required maxLength={60} aria-label={t("channelName")} placeholder={t("channelName")} className="h-10 rounded-[10px] border border-line bg-paper px-3" />
            </ChatForm></div>
          </details>
        )}
        <p className="text-xs text-ink-soft">{t("privacy")}</p>
      </aside>

      <section className="flex min-h-[70dvh] flex-col rounded-[var(--radius-panel)] border border-line bg-sheet" aria-labelledby="ch-h" data-testid="team-channel" data-channel={label(cur)}>
        <header className="border-b border-line px-5 py-3">
          <h2 id="ch-h" className="text-xl font-extrabold"># {label(cur)}</h2>
          <p className="text-sm text-ink-soft">{cur.kind === "project" ? t("projectHint") : cur.kind === "general" ? t("generalHint") : t("topicHint")}</p>
        </header>
        <ol className="flex flex-1 flex-col gap-3 px-5 py-4" aria-live="polite" data-testid="team-messages">
          {msgs.length === 0 && <li className="text-ink-soft">{t("empty")}</li>}
          {msgs.map((m) => {
            const mine = m.sender_id === profile.id;
            const f = m.file_assets;
            return (
              <li key={m.id} className={`flex max-w-[85%] flex-col gap-1 ${mine ? "self-end items-end" : "self-start items-start"}`}>
                <span className="text-xs text-ink-soft">{mine ? t("you") : who.get(m.sender_id)} · {format.dateTime(new Date(m.created_at), { dateStyle: "short", timeStyle: "short" })}</span>
                {m.body && <p className={`whitespace-pre-line break-words rounded-[16px] px-4 py-2.5 ${mine ? "bg-tunnel text-paper" : "bg-cream"}`} dir="auto">{m.body}</p>}
                {f && (f.mime.startsWith("image/") && f.mime !== "image/svg+xml"
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <a href={`/api/files/${f.id}`} target="_blank" rel="noopener"><img src={`/api/files/${f.id}`} alt={f.name} className="max-h-60 rounded-[14px] ring-1 ring-line" /></a>
                  : <a href={`/api/files/${f.id}`} target="_blank" rel="noopener" data-team-file className="rounded-[14px] bg-paper px-4 py-2.5 font-semibold ring-1 ring-line hover:underline"><FileName name={f.name} /></a>)}
                {!f && m.file_id === null && !m.body && <span className="text-sm text-ink-soft">{t("removedFile")}</span>}
              </li>
            );
          })}
        </ol>
        <div className="sticky bottom-0 grid gap-2 rounded-b-[var(--radius-panel)] border-t border-line bg-sheet px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <TeamComposer channel={cur.id} />
          <details data-testid="team-attach"><summary className="cursor-pointer text-sm font-semibold text-tunnel">{t("attach")}</summary>
            <div className="mt-2"><FileUploader target={{ orgId: ws.id, entityType: "team_channel", entityId: cur.id }} purposes={["general"]} /></div>
          </details>
        </div>
      </section>
      <LiveRefresh table="team_messages" filter={`channel_id=eq.${cur.id}`} />
    </div>
  );
}
