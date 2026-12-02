import { getFormatter, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { createClient } from "@/lib/supabase/server";

/** Workspace inbox (server component): conversations with the other side, last message and unread count. */
export type InboxRow = { id: string; kind: "direct" | "order" | "rfq"; subject: string; order_id: string | null; last_message_at: string;
  other_names: string | null; last_body: string | null; unread: number };

export async function Inbox({ slug, orgId, current, hrefBase }: { slug: string; orgId: string; current?: string; locale: Locale; hrefBase?: string }) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("inbox", { p_org: orgId });
  const rows = (data ?? []) as InboxRow[];
  const t = await getTranslations("social");
  const format = await getFormatter();
  if (rows.length === 0) return <p className="py-6 text-ink-soft">{t("inboxEmpty")}</p>;
  return (
    <ul className="divide-y divide-line">
      {rows.map((r) => (
        <li key={r.id}>
          <Link href={`${hrefBase ?? `/app/${slug}/messages`}/${r.id}`} aria-current={r.id === current ? "page" : undefined}
            className={`grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 px-3 py-3.5 hover:bg-ink/4 ${r.id === current ? "bg-tunnel-tint" : ""}`}>
            <span className={`truncate ${r.unread > 0 ? "font-extrabold" : "font-semibold"}`}>{r.other_names ?? "—"}</span>
            <span className="text-xs text-ink-soft tabular-nums">{format.relativeTime(new Date(r.last_message_at))}</span>
            <span className="truncate text-sm text-ink-soft">
              <span className="me-1.5 font-semibold text-ink">{r.kind === "order" ? <span dir="ltr">{r.subject}</span> : r.subject}</span>{r.last_body ?? ""}
            </span>
            {r.unread > 0 ? (
              <span className="grid h-6 min-w-6 place-items-center justify-self-end rounded-full bg-tunnel px-1.5 text-xs font-bold text-paper" aria-label={t("unread", { count: r.unread })}>{r.unread}</span>
            ) : <span />}
          </Link>
        </li>
      ))}
    </ul>
  );
}
