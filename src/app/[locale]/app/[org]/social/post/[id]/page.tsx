import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { TextField } from "@/components/ui/field";
import { CopyButton, SocialForm } from "@/components/social-center/forms";
import { PostEditor } from "@/components/social-center/editor";
import { addMetrics, approveInternal, markPublished, requestReview, savePost, setArchived } from "@/lib/actions/social-center";
import { hasSocialCenter } from "@/lib/data/features";
import { pillFor, textFor } from "@/lib/social";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Post = { id: string; title: string; body: string; variants: Record<string, string>; networks: string[]; format: string; media: string[]; scheduled_at: string | null;
  status: string; client_id: string | null; campaign: string | null; published: Record<string, { url: string; at: string }>; review_expires_at: string | null };
type Fb = { id: string; author_name: string; decision: string; comment: string | null; internal: boolean; created_at: string };
type Metric = { network: string; source: string; reach: number | null; impressions: number | null; likes: number | null; comments: number | null; shares: number | null; saves: number | null; clicks: number | null; video_views: number | null; recorded_at: string };
const M = ["reach", "impressions", "likes", "comments", "shares", "saves", "clicks", "video_views"] as const;

/** One post: edit, approval (client link or internal), manual publishing log per network, and results. */
export default async function PostPage({ params }: { params: Promise<{ locale: Locale; org: string; id: string }> }) {
  const { locale, org, id } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!(can("social.view") || can("social.publish")) || !(await hasSocialCenter())) notFound();
  const [t, format] = await Promise.all([getTranslations("sc"), getFormatter()]);
  const supabase = await createClient();
  const { data } = await supabase.from("social_posts").select("*").eq("id", id).eq("org_id", ws.id).maybeSingle();
  if (!data) notFound();
  const p = data as Post;
  const [{ data: fb }, { data: mt }, { data: cl }] = await Promise.all([
    supabase.from("social_feedback").select("*").eq("post_id", id).order("created_at"),
    supabase.from("social_metrics").select("*").eq("post_id", id).order("recorded_at", { ascending: false }),
    supabase.from("contacts").select("id, name").eq("org_id", ws.id).eq("kind", "client").order("name").limit(200),
  ]);
  const feedback = (fb ?? []) as Fb[]; const metrics = (mt ?? []) as Metric[]; const clients = (cl ?? []) as { id: string; name: string }[];
  const publish = can("social.publish");
  const local = (d: string | null) => (d ? new Date(new Date(d).getTime() - new Date(d).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");
  const card = "rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line";
  const reviewable = ["draft", "changes_requested", "in_review"].includes(p.status);
  const canPublish = ["approved", "published"].includes(p.status);
  return (
    <div className="mx-auto grid min-w-0 max-w-6xl gap-6 [&>*]:min-w-0">
      <div>
        <Link href={`/app/${ws.slug}/social`} className="text-sm font-semibold text-tunnel underline">{t("title")}</Link>
        <div className="mt-2 flex flex-wrap items-center gap-3"><h1 className="display text-4xl text-tunnel">{p.title}</h1>
          <span className={`rounded-full px-3 py-1 text-sm font-semibold ${pillFor[p.status]}`} data-testid="post-status" data-status={p.status}>{t(`st_${p.status}`)}</span></div>
      </div>

      <section className={card} aria-labelledby="ap">
        <h2 id="ap" className="text-lg font-bold">{t("approval")}</h2>
        {feedback.length > 0 && (
          <ul className="mt-3 grid gap-2 text-sm" data-testid="feedback">
            {feedback.map((f) => <li key={f.id} className="rounded-[12px] bg-cream p-3"><b>{f.author_name}</b> {t(`d_${f.decision}`)}{f.comment ? `: ${f.comment}` : ""}
              <span className="block text-xs text-ink-soft">{format.dateTime(new Date(f.created_at), { dateStyle: "medium", timeStyle: "short" })}</span></li>)}
          </ul>
        )}
        {publish && reviewable && (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 [&>*]:min-w-0">
            <SocialForm action={requestReview} submit={t("sendReview")} className="grid content-start gap-2" testId="send-review"><input type="hidden" name="id" value={p.id} /></SocialForm>
            <SocialForm action={approveInternal} submit={t("approveSelf")} variant="quiet" className="grid gap-2"><input type="hidden" name="id" value={p.id} /><TextField name="note" label={t("note")} maxLength={500} /></SocialForm>
          </div>
        )}
      </section>

      {canPublish && (
        <section className={card} aria-labelledby="pub" data-testid="publishing">
          <h2 id="pub" className="text-lg font-bold">{t("publish")}</h2>
          <p className="mt-1 text-sm text-ink-soft">{t("publishHint")}</p>
          <ul className="mt-3 grid gap-3">
            {p.networks.map((n) => (
              <li key={n} className="grid gap-2 rounded-[14px] p-3 ring-1 ring-line" data-network={n}>
                <p className="flex flex-wrap items-center gap-2"><b>{t(`n_${n}`)}</b>
                  {p.published[n] ? <a href={p.published[n].url} target="_blank" rel="noopener noreferrer" className="text-sm text-ok underline">{t("publishedOn", { network: t(`n_${n}`) })} · {format.dateTime(new Date(p.published[n].at), { dateStyle: "short", timeStyle: "short" })}</a>
                    : <CopyButton text={textFor(p.body, p.variants, n)} />}</p>
                {publish && !p.published[n] && (
                  <SocialForm action={markPublished} submit={t("markPublished")} size="sm" className="flex flex-wrap items-end gap-2">
                    <input type="hidden" name="id" value={p.id} /><input type="hidden" name="network" value={n} />
                    <TextField id={`url-${n}`} name="url" type="url" label={t("postUrl")} required dir="ltr" placeholder="https://" />
                  </SocialForm>
                )}
                {publish && p.published[n] && (
                  <details><summary className="cursor-pointer text-sm font-semibold">{t("results")}</summary>
                    <SocialForm action={addMetrics} submit={t("saveMetrics")} size="sm" className="mt-2 grid gap-2" testId={`metrics-${n}`}>
                      <input type="hidden" name="id" value={p.id} /><input type="hidden" name="network" value={n} />
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{M.map((m) => <TextField key={m} id={`${m}-${n}`} name={m} type="number" min={0} label={t(`m_${m}`)} />)}</div>
                    </SocialForm>
                  </details>
                )}
              </li>
            ))}
          </ul>
          {metrics.length > 0 && (
            <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[640px] text-sm" data-testid="metrics">
              <thead><tr className="text-ink-soft"><th className="py-1 text-start">{t("network")}</th>{M.map((m) => <th key={m} className="py-1 text-start">{t(`m_${m}`)}</th>)}<th /></tr></thead>
              <tbody className="divide-y divide-line">{metrics.map((m, i) => (
                <tr key={i}><td className="py-1.5 font-semibold">{t(`n_${m.network}`)}</td>{M.map((k) => <td key={k} className="tn-num">{m[k] ?? "—"}</td>)}
                  <td className="text-xs text-ink-soft">{m.source === "manual" ? t("manual") : "API"} · {format.dateTime(new Date(m.recorded_at), { dateStyle: "short" })}</td></tr>))}</tbody>
            </table><p className="mt-2 text-xs text-ink-soft">{t("resultsHint")}</p></div>
          )}
        </section>
      )}

      {publish && p.status !== "published" && (
        <SocialForm action={savePost} submit={t("save")} className="grid gap-6" testId="post-form">
          <input type="hidden" name="id" value={p.id} /><input type="hidden" name="org" value={ws.id} />
          <PostEditor org={ws.id} clients={clients} init={{ title: p.title, body: p.body, variants: p.variants, networks: p.networks, format: p.format, media: p.media, when: local(p.scheduled_at), client: p.client_id ?? "", campaign: p.campaign ?? "" }} />
        </SocialForm>
      )}
      {publish && (
        <SocialForm action={setArchived} submit={p.status === "archived" ? t("unarchive") : t("archive")} variant="ghost" size="sm" className="flex">
          <input type="hidden" name="id" value={p.id} /><input type="hidden" name="archive" value={String(p.status !== "archived")} />
        </SocialForm>
      )}
    </div>
  );
}
