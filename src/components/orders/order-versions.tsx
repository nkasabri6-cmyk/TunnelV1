import { getFormatter, getTranslations } from "next-intl/server";
import { hasVersions } from "@/lib/data/features";
import { createClient } from "@/lib/supabase/server";

type V = { id: string; name: string; note: string | null; at: string; n: number; decision: "approved" | "changes" | null; decision_note: string | null; decided_at: string | null };
type R = { included: number | null; used: number; approved: boolean; versions: V[]; finals: { id: string; name: string; at: string }[] };

/** Every version sent on the order with the customer's decision, and revision rounds used vs included. */
export async function OrderVersions({ order, side }: { order: string; side: "vendor" | "buyer" }) {
  if (!(await hasVersions())) return null;
  const supabase = await createClient();
  const { data } = await supabase.rpc("order_versions", { p_order: order });
  const r = data as R | null;
  if (!r || (r.versions.length === 0 && r.finals.length === 0)) return null;
  const [t, format] = await Promise.all([getTranslations("versions"), getFormatter()]);
  const when = (d: string) => format.dateTime(new Date(d), { dateStyle: "medium", timeStyle: "short" });
  const extra = r.included !== null && r.used > r.included;
  return (
    <section aria-labelledby="versions" className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line" data-testid="order-versions">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="versions" className="text-xl font-extrabold">{t("title")}</h2>
        <span className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${extra ? "bg-wine-tint text-wine" : "bg-sky text-tunnel"}`} data-used={r.used} data-included={r.included ?? ""}>
          {r.included === null ? t("roundsUsed", { used: r.used }) : t("roundsOf", { used: r.used, included: r.included })}
        </span>
      </div>
      {extra && <p className="mt-2 text-sm font-semibold text-wine">{side === "buyer" ? t("extraBuyer") : t("extraVendor")}</p>}
      <ol className="mt-4 grid gap-3">
        {r.versions.map((v) => (
          <li key={v.id} className="rounded-[14px] bg-paper p-3 ring-1 ring-line" data-version={v.n} data-decision={v.decision ?? "pending"}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <a href={`/api/files/${v.id}`} className="font-semibold text-tunnel hover:underline">{t("version", { n: v.n })} · <bdi>{v.name}</bdi></a>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${v.decision === "approved" ? "bg-ok/10 text-ok" : v.decision === "changes" ? "bg-wine-tint text-wine" : "bg-ink/5"}`}>
                {v.decision ? t(`d_${v.decision}`) : t("waiting")}
              </span>
            </div>
            <p className="text-xs text-ink-soft">{when(v.at)}{v.note ? ` · ${v.note}` : ""}</p>
            {v.decision_note && <p className="mt-1 whitespace-pre-line text-sm" dir="auto">“{v.decision_note}”</p>}
          </li>
        ))}
      </ol>
      {r.finals.length > 0 && (
        <div className="mt-4">
          <h3 className="font-bold">{t("finals")}</h3>
          <ul className="mt-2 grid gap-1 text-sm">{r.finals.map((f) => <li key={f.id}><a href={`/api/files/${f.id}`} className="text-tunnel hover:underline"><bdi>{f.name}</bdi></a> · {when(f.at)}</li>)}</ul>
        </div>
      )}
    </section>
  );
}
