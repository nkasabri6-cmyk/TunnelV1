import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { OutdoorTabs } from "@/components/outdoor/vendor-tabs";
import { SubmitButton } from "@/components/ui/submit-button";
import { reviewPhoto } from "@/lib/actions/outdoor";
import { hasOutdoor } from "@/lib/data/features";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Ph = { file_id: string; order_id: string; site_id: string | null; kind: string; status: string; review_note: string | null; created_at: string; file_assets: { name: string; mime: string } | null };
type Item = { order_id: string; selection: { site_id: string; code: string; city: string } };

/**
 * Installation photos from the field: a manager checks each one (site, kind) and approves it before the customer sees it.
 * Rejected photos stay internal.
 */
export default async function Proofs({ params, searchParams }: { params: Promise<{ locale: Locale; org: string }>; searchParams: Promise<{ s?: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!can("orders.manage") || !(await hasOutdoor())) notFound();
  const t = await getTranslations("outdoorBiz");
  const format = await getFormatter();
  const tab = (await searchParams).s === "done" ? "done" : "pending";
  const supabase = await createClient();
  let q = supabase.from("outdoor_pop_photos").select("file_id, order_id, site_id, kind, status, review_note, created_at, file_assets(name, mime)").eq("org_id", ws.id).order("created_at", { ascending: false }).limit(200);
  q = tab === "pending" ? q.eq("status", "pending") : q.neq("status", "pending");
  const { data, error } = await q;
  if (error) notFound();
  const photos = (data ?? []) as unknown as Ph[];
  const orderIds = [...new Set(photos.map((p) => p.order_id))];
  const [{ data: items }, { data: orders }] = await Promise.all([
    supabase.from("order_items").select("order_id, selection").in("order_id", orderIds.length ? orderIds : ["00000000-0000-0000-0000-000000000000"]),
    supabase.from("orders").select("id, number").in("id", orderIds.length ? orderIds : ["00000000-0000-0000-0000-000000000000"]),
  ]);
  const sitesOf = (oid: string) => ((items ?? []) as Item[]).filter((i) => i.order_id === oid).map((i) => i.selection);
  const num = new Map((orders ?? []).map((o) => [o.id, o.number]));
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="mb-4 text-[clamp(1.8rem,4vw,2.4rem)] font-extrabold tracking-[-0.01em]">{t("tabProofs")}</h1>
      <OutdoorTabs slug={ws.slug} active="/proofs" manage={can("catalog.manage")} orders />
      <p className="mb-4 text-ink-soft">{t("proofsIntro")}</p>
      <div className="mb-5 flex gap-2">
        {(["pending", "done"] as const).map((k) => <Link key={k} href={`/app/${ws.slug}/outdoor/proofs${k === "done" ? "?s=done" : ""}`} aria-current={tab === k ? "page" : undefined}
          className={`rounded-full px-4 py-2 text-sm font-semibold ring-1 ${tab === k ? "bg-ink text-paper ring-ink" : "ring-line hover:ring-ink"}`}>{t(`proofs_${k}`)}</Link>)}
      </div>
      {photos.length === 0 ? <p className="rounded-[18px] bg-cream p-5 text-ink-soft">{tab === "pending" ? t("noPendingProofs") : t("noProofs")}</p> : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {photos.map((p) => (
            <li key={p.file_id} className="overflow-hidden rounded-[18px] bg-paper ring-1 ring-line" data-testid="proof">
              {p.file_assets?.mime.startsWith("image/")
                ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={`/api/files/${p.file_id}`} alt={p.file_assets?.name ?? ""} className="aspect-[4/3] w-full bg-mist object-cover" />
                : <a href={`/api/files/${p.file_id}`} className="grid aspect-[4/3] place-items-center bg-mist text-sm font-semibold">{p.file_assets?.name}</a>}
              <div className="grid gap-2 p-4 text-sm">
                <p className="font-semibold">{num.get(p.order_id)} · {format.dateTime(new Date(p.created_at), { dateStyle: "short", timeStyle: "short" })}</p>
                {p.status !== "pending" ? (
                  <p className={p.status === "approved" ? "text-ok" : "text-wine"}>{t(`pr_${p.status}`)} · {t(`pk_${p.kind}`)}{p.review_note ? ` · ${p.review_note}` : ""}</p>
                ) : (
                  <form action={reviewPhoto} className="grid gap-2">
                    <input type="hidden" name="file" value={p.file_id} />
                    <select name="site" aria-label={t("site")} defaultValue={p.site_id ?? sitesOf(p.order_id)[0]?.site_id ?? ""} className="h-10 rounded-[10px] border border-line px-2">
                      {sitesOf(p.order_id).map((s) => <option key={s.site_id} value={s.site_id}>{s.code} · {s.city}</option>)}
                    </select>
                    <select name="kind" aria-label={t("photoKind")} defaultValue={p.kind} className="h-10 rounded-[10px] border border-line px-2">{["installed", "live", "removed", "issue"].map((k) => <option key={k} value={k}>{t(`pk_${k}`)}</option>)}</select>
                    <input name="note" placeholder={t("rejectReason")} aria-label={t("rejectReason")} maxLength={300} className="h-10 rounded-[10px] border border-line px-2" />
                    <div className="flex gap-2">
                      <button name="approve" value="true" className="h-10 flex-1 rounded-full bg-tunnel font-semibold text-paper">{t("approvePhoto")}</button>
                      <SubmitButton variant="quiet" size="sm" name="approve" value="false">{t("rejectPhoto")}</SubmitButton>
                    </div>
                  </form>
                )}
                <Link href={`/app/${ws.slug}/orders/${p.order_id}`} className="font-semibold text-tunnel">{t("openOrder")}</Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
