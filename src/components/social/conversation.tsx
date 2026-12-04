import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { Inbox } from "@/components/social/inbox";
import { LiveRefresh } from "@/components/social/live-refresh";
import { MessageForm } from "@/components/social/forms";
import { getUser } from "@/lib/session";
import { hasTrust } from "@/lib/data/features";
import { blockConversation } from "@/lib/actions/trust";
import { ReportButton } from "@/components/trust/report-button";
import { TrustForm } from "@/components/trust/trust-form";
import { createClient } from "@/lib/supabase/server";

type Msg = { id: string; sender_id: string; sender_org_id: string; body: string; created_at: string };

/** One conversation (used by the Business Center and the customer app with their own links). */
export async function ConversationView({ ws, id, locale, base, orderHref }: {
  ws: { id: string; slug: string }; id: string; locale: Locale; base: string; orderHref?: (orderId: string) => string;
}) {
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const { data: conv } = await supabase.from("conversations").select("id,kind,subject,order_id").eq("id", id).maybeSingle();
  if (!conv) notFound();
  const { data: parts } = await supabase.from("conversation_orgs").select("org_id").eq("conversation_id", id);
  const orgIds = (parts ?? []).map((p) => p.org_id as string);
  if (!orgIds.includes(ws.id)) notFound();
  const [{ data: md }, { data: names }, user] = await Promise.all([
    supabase.from("messages").select("id,sender_id,sender_org_id,body,created_at").eq("conversation_id", id).order("created_at").limit(500),
    supabase.rpc("org_display_names", { p_ids: orgIds }),
    getUser(),
  ]);
  await supabase.rpc("mark_read", { p_conv: id });
  const msgs = (md ?? []) as Msg[];
  const name = new Map(((names ?? []) as { id: string; name: string }[]).map((n) => [n.id, n.name]));
  const others = orgIds.filter((o) => o !== ws.id).map((o) => name.get(o) ?? "—").join(", ");
  const t = await getTranslations("social");
  const tt = await getTranslations("trust");
  const trust = await hasTrust();
  const { data: blocks } = trust ? await supabase.from("conversation_blocks").select("org_id").eq("conversation_id", id) : { data: [] };
  const iBlocked = (blocks ?? []).some((b) => b.org_id === ws.id);
  const theyBlocked = (blocks ?? []).some((b) => b.org_id !== ws.id);
  const format = await getFormatter();
  const toOrder = conv.order_id ? (orderHref ? orderHref(conv.order_id) : `/app/${ws.slug}/orders/${conv.order_id}`) : null;

  return (
    <div className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <aside className="hidden self-start overflow-hidden rounded-[var(--radius-panel)] border border-line bg-sheet lg:block">
        <h2 className="border-b border-line px-3 py-3 font-extrabold">{t("inbox")}</h2>
        <Inbox slug={ws.slug} orgId={ws.id} current={id} locale={locale} hrefBase={base} />
      </aside>

      <section className="flex min-h-[70dvh] min-w-0 flex-col rounded-[var(--radius-panel)] border border-line bg-sheet">
        <header className="border-b border-line px-4 py-3 sm:px-5">
          <Link href={base} className="text-sm font-semibold text-tunnel hover:underline lg:hidden">← {t("inbox")}</Link>
          <h1 className="mt-1 text-xl font-extrabold sm:text-2xl">{others}</h1>
          <p className="text-sm text-ink-soft">
            {t(`kind_${conv.kind}`)} · {conv.kind === "order" ? <span dir="ltr">{conv.subject}</span> : conv.subject}
            {toOrder && <> · <Link href={toOrder} className="font-semibold text-tunnel hover:underline">{t("openOrder")}</Link></>}
          </p>
          {trust && (
            <div className="mt-2 flex flex-wrap items-center gap-2" data-testid="conv-safety">
              <TrustForm action={blockConversation} submit={iBlocked ? tt("unblock") : tt("block")} variant="ghost">
                <input type="hidden" name="conv" value={id} /><input type="hidden" name="org" value={ws.id} /><input type="hidden" name="block" value={String(!iBlocked)} />
              </TrustForm>
              <ReportButton kind="conversation" target={id} />
            </div>
          )}
          {iBlocked && <p className="mt-2 rounded-[12px] bg-mist px-3 py-2 text-sm" data-testid="blocked-by-me">{tt("youBlocked")}</p>}
        </header>

        <ol className="flex flex-1 flex-col gap-3 px-4 py-5 sm:px-5" aria-live="polite">
          {msgs.length === 0 && <li className="text-ink-soft">{t("noMessages")}</li>}
          {msgs.map((m) => {
            const mine = m.sender_org_id === ws.id;
            return (
              <li key={m.id} className={`flex max-w-[85%] flex-col gap-1 sm:max-w-[70%] ${mine ? "self-end items-end" : "self-start items-start"}`}>
                <span className="text-xs text-ink-soft">
                  {m.sender_id === user?.id ? t("you") : name.get(m.sender_org_id)} · {format.dateTime(new Date(m.created_at), { dateStyle: "short", timeStyle: "short" })}
                </span>
                <p className={`whitespace-pre-line break-words rounded-[18px] px-4 py-2.5 leading-relaxed ${mine ? "rounded-ee-md bg-tunnel text-paper" : "rounded-es-md bg-cream"}`}>{m.body}</p>
              </li>
            );
          })}
        </ol>

        <div className="sticky bottom-0 rounded-b-[var(--radius-panel)] border-t border-line bg-sheet px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
          {theyBlocked ? <p className="py-2 text-sm font-semibold text-ink-soft" data-testid="blocked-by-them">{tt("theyBlocked")}</p> : <MessageForm conv={id} org={ws.id} slug={ws.slug} />}
        </div>
      </section>
      <LiveRefresh table="messages" filter={`conversation_id=eq.${id}`} />
    </div>
  );
}
