import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { buttonClass } from "@/components/ui/button";
import { Stars } from "@/components/social/stars";
import { moderateReview } from "@/lib/actions/social";
import { createClient } from "@/lib/supabase/server";

type Review = { id: string; rating: number; body: string | null; vendor_reply: string | null; hidden: boolean; created_at: string; vendor_org_id: string; buyer_org_id: string };

export default async function AdminReviews({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const supabase = await createClient();
  const { data } = await supabase.from("reviews").select("id,rating,body,vendor_reply,hidden,created_at,vendor_org_id,buyer_org_id").order("created_at", { ascending: false }).limit(300);
  const rows = (data ?? []) as Review[];
  const ids = [...new Set(rows.flatMap((r) => [r.vendor_org_id, r.buyer_org_id]))];
  const { data: names } = ids.length ? await supabase.rpc("org_display_names", { p_ids: ids }) : { data: [] };
  const name = new Map(((names ?? []) as { id: string; name: string }[]).map((n) => [n.id, n.name]));
  const t = await getTranslations("social");
  const format = await getFormatter();
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="display text-5xl">{t("moderation")}</h1>
      {rows.length === 0 && <p className="mt-6 text-ink-soft">{t("noReviews")}</p>}
      <ul className="mt-6 grid gap-4">
        {rows.map((r) => (
          <li key={r.id} className={`grid gap-3 rounded-[var(--radius-panel)] p-5 ring-1 sm:grid-cols-[minmax(0,1fr)_auto] ${r.hidden ? "bg-ink/5 ring-line" : "bg-sheet ring-line"}`}>
            <div className="min-w-0">
              <p className="font-bold">{name.get(r.vendor_org_id)} <span className="font-normal text-ink-soft">← {name.get(r.buyer_org_id)}</span></p>
              <div className="mt-1 flex flex-wrap items-center gap-3">
                <Stars value={r.rating} label={t("stars", { n: r.rating })} size="text-lg" />
                <span className="text-sm text-ink-soft">{format.dateTime(new Date(r.created_at), { dateStyle: "medium" })}</span>
                {r.hidden && <span className="rounded-full bg-ink/10 px-2 py-0.5 text-xs font-bold">{t("reviewHidden")}</span>}
              </div>
              {r.body && <p className="mt-2 whitespace-pre-line">{r.body}</p>}
              {r.vendor_reply && <p className="mt-2 border-s-2 border-tunnel ps-3 text-sm"><span className="font-semibold">{t("vendorReply")}:</span> {r.vendor_reply}</p>}
            </div>
            <form action={moderateReview} className="self-start">
              <input type="hidden" name="review" value={r.id} /><input type="hidden" name="hidden" value={r.hidden ? "false" : "true"} />
              <button className={buttonClass(r.hidden ? "quiet" : "danger", "sm", r.hidden ? "" : "border border-bad/40")}>{r.hidden ? t("unhide") : t("hide")}</button>
            </form>
          </li>
        ))}
      </ul>
    </div>
  );
}
