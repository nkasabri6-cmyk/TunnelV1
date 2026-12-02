import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { PromotionForm } from "@/components/promotions/forms";
import { buttonClass } from "@/components/ui/button";
import { togglePromotion } from "@/lib/actions/promotions";
import { hasPromotions } from "@/lib/data/features";
import { shekel } from "@/lib/domain/pricing";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Promo = { id: string; title: string; kind: "percent" | "amount"; value: number; offering_ids: string[] | null; code: string | null; min_subtotal: number;
  starts_at: string; ends_at: string | null; max_uses: number | null; uses: number; active: boolean };

export default async function Promotions({ params }: { params: Promise<{ locale: Locale; org: string }> }) {
  const { locale, org } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!can("catalog.manage") || !(await hasPromotions())) notFound();
  const [t, format] = await Promise.all([getTranslations("promo"), getFormatter()]);
  const supabase = await createClient();
  const [{ data: promos }, { data: products }] = await Promise.all([
    supabase.from("promotions").select("*").eq("org_id", ws.id).order("created_at", { ascending: false }).returns<Promo[]>(),
    supabase.from("offerings").select("id,title").eq("org_id", ws.id).neq("status", "archived").order("title"),
  ]);
  const now = new Date().toISOString();
  const status = (p: Promo) => !p.active ? "off" : p.max_uses != null && p.uses >= p.max_uses ? "used" : p.starts_at > now ? "scheduled" : p.ends_at && p.ends_at <= now ? "ended" : "active";
  const tone: Record<string, string> = { active: "bg-ok/10 text-ok", scheduled: "bg-tunnel-tint text-tunnel", ended: "bg-canvas text-ink-soft", used: "bg-canvas text-ink-soft", off: "bg-canvas text-ink-soft" };
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-[clamp(1.9rem,4vw,2.6rem)] font-black">{t("title")}</h1>
      <p className="mt-1 max-w-[70ch] text-ink-soft">{t("intro")}</p>
      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section aria-labelledby="list">
          <h2 id="list" className="text-xl font-extrabold">{t("list")}</h2>
          {(promos ?? []).length === 0 ? <p className="mt-3 text-ink-soft">{t("empty")}</p> : (
            <ul className="mt-3 grid gap-3">
              {(promos ?? []).map((p) => {
                const st = status(p);
                return (
                  <li key={p.id} className="rounded-[18px] bg-paper p-4 ring-1 ring-line">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold">{p.title}</p>
                        <p className="text-sm text-ink-soft">
                          {p.kind === "percent" ? t("off", { n: p.value }) : t("offAmount", { amount: shekel(p.value, locale) })}
                          {" · "}{p.offering_ids ? t("products", { n: p.offering_ids.length }) : t("wholeStore")}
                          {p.min_subtotal > 0 ? ` · ${t("minLabel", { amount: shekel(p.min_subtotal, locale) })}` : ""}
                        </p>
                        <p className="text-sm text-ink-soft">{format.dateTime(new Date(p.starts_at), { dateStyle: "medium" })}{p.ends_at ? ` – ${format.dateTime(new Date(p.ends_at), { dateStyle: "medium" })}` : ""} · {t("uses", { n: p.uses })}{p.max_uses ? ` / ${p.max_uses}` : ""}</p>
                        {p.code && <p className="mt-1"><span className="rounded-full bg-wine-tint px-2.5 py-0.5 text-sm font-bold text-wine" dir="ltr">{p.code}</span></p>}
                      </div>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${tone[st]}`}>{t(`st_${st}`)}</span>
                    </div>
                    <form action={togglePromotion} className="mt-3">
                      <input type="hidden" name="id" value={p.id} /><input type="hidden" name="active" value={p.active ? "0" : "1"} />
                      <button className={buttonClass(p.active ? "ghost" : "quiet", "sm")} aria-label={`${p.active ? t("turnOff") : t("turnOn")}: ${p.title}`}>{p.active ? t("turnOff") : t("turnOn")}</button>
                    </form>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <section aria-labelledby="new" className="rounded-[20px] bg-paper p-5 ring-1 ring-line">
          <h2 id="new" className="text-xl font-extrabold">{t("new")}</h2>
          <div className="mt-4"><PromotionForm orgId={ws.id} products={products ?? []} today={new Date().toISOString().slice(0, 10)} /></div>
        </section>
      </div>
    </div>
  );
}
