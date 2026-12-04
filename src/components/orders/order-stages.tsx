import { getTranslations } from "next-intl/server";
import { StageForm } from "@/components/orders/stage-form";
import { hasOrderStages } from "@/lib/data/features";
import { createClient } from "@/lib/supabase/server";

type Stage = { key: string; sort: number; status: string; waiting_on: string | null; state: "done" | "current" | "next" | "stopped" };
const RANK: Record<string, number> = { pending_vendor: 0, accepted: 1, in_production: 2, ready: 3, shipped: 4, delivered: 5, completed: 6 };

/** Where the order stands in its field's stages; the vendor can move it forward. */
export async function OrderStages({ order, side, canMove, fulfillment, status }: { order: string; side: "vendor" | "buyer"; canMove: boolean; fulfillment: string; status: string }) {
  if (!(await hasOrderStages())) return null;
  const t = await getTranslations("stages");
  const supabase = await createClient();
  const { data } = await supabase.rpc("order_stages", { p_order: order });
  const stages = (data ?? []) as Stage[];
  if (stages.length === 0 || stages[0].state === "stopped") return null;
  const cur = stages.find((s) => s.state === "current");
  const waiting = cur?.waiting_on;
  const options = canMove && !["pending_vendor", "completed", "declined", "cancelled"].includes(status)
    ? stages.filter((s) => s.state !== "current" && RANK[s.status] >= RANK[status] && !["completed", "pending_vendor"].includes(s.status) && !(s.status === "shipped" && fulfillment !== "shipping"))
        .map((s) => ({ key: s.key, label: t(`s_${s.key}`) }))
    : [];
  return (
    <section aria-labelledby="stages" className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line" data-testid="order-stages" data-current={cur?.key}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="stages" className="text-xl font-extrabold">{t("title")}</h2>
        {waiting && cur && (
          <span className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${waiting === "customer" ? "bg-wine-tint text-wine" : "bg-sky text-tunnel"}`} data-waiting={waiting}>
            {waiting === "customer" ? (side === "buyer" ? t("waitingYou") : t("waitingCustomer")) : (side === "vendor" ? t("waitingYou") : t("waitingVendor"))}
          </span>
        )}
      </div>
      <ol className="mt-4 grid gap-0">
        {stages.map((s, i) => (
          <li key={s.key} className="relative flex gap-3 pb-4 last:pb-0" data-stage={s.key} data-state={s.state}>
            {i < stages.length - 1 && <span aria-hidden className={`absolute start-[0.6rem] top-6 h-[calc(100%-1rem)] w-0.5 ${s.state === "done" ? "bg-tunnel" : "bg-line"}`} />}
            <span aria-hidden className={`mt-1 grid size-5 shrink-0 place-items-center rounded-full text-[0.6rem] font-bold ${s.state === "done" ? "bg-tunnel text-paper" : s.state === "current" ? "bg-paper ring-4 ring-tunnel" : "bg-paper ring-2 ring-line"}`}>{s.state === "done" ? "✓" : ""}</span>
            <span className="min-w-0">
              <span className={`block ${s.state === "current" ? "font-extrabold" : s.state === "done" ? "font-semibold" : "text-ink-soft"}`}>{t(`s_${s.key}`)}</span>
              {s.state === "current" && <span className="block text-sm text-ink-soft">{t(`d_${s.key}`)}</span>}
            </span>
          </li>
        ))}
      </ol>
      {options.length > 0 && <StageForm order={order} options={options} />}
    </section>
  );
}
