import { notFound } from "next/navigation";
import { InfoRequestForm } from "@/components/orders/brief-info";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { StatusPill } from "@/components/ui/notice";
import { OrderActions } from "@/components/orders/order-actions";
import { FileList } from "@/components/files/file-list";
import { FileUploader } from "@/components/files/file-uploader";
import { OrderTimeline } from "@/components/orders/timeline";
import { OrderWork } from "@/components/orders/order-work";
import { nextStatuses, STATUS_TONE, type OrderStatus } from "@/lib/domain/order-flow";
import { shekel } from "@/lib/domain/pricing";
import { describeBrief, describeSelection, type SpecSnapshot } from "@/lib/domain/order-item-text";
import { requireWorkspace } from "@/lib/session";
import { buttonClass } from "@/components/ui/button";
import { ReviewForm, ReviewReplyForm } from "@/components/social/forms";
import { Stars } from "@/components/social/stars";
import { openOrderChat } from "@/lib/actions/social";
import { orderAgain } from "@/lib/actions/home";
import { createClient } from "@/lib/supabase/server";
import { hasPayments } from "@/lib/data/features";
import { CustomerPayment, VendorPayment } from "@/components/payments/sections";
import { OrderStages } from "@/components/orders/order-stages";
import { OrderVersions } from "@/components/orders/order-versions";
import { OrderBrandFiles } from "@/components/brand/order-brand";
import { hasBrandCenter } from "@/lib/data/features";

type Order = { id: string; number: string; status: OrderStatus; buyer_org_id: string; vendor_org_id: string; buyer_user_id: string; fulfillment: string;
  shipping_address: Record<string, string> | null; buyer_note: string | null; subtotal: number; discount?: number; shipping: number; vat: number; vat_exempt: boolean;
  total: number; commission: number; commission_bps: number; lead_days: number; created_at: string; source: string; payment_status: string };

export default async function OrderPage({ params }: { params: Promise<{ locale: Locale; org: string; id: string }> }) {
  const { locale, org, id } = await params;
  setRequestLocale(locale);
  const { profile, ws, can } = await requireWorkspace(locale, org);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const { data: o } = await supabase.from("orders").select("*").eq("id", id).maybeSingle<Order>();
  if (!o || (o.buyer_org_id !== ws.id && o.vendor_org_id !== ws.id)) notFound();
  const [{ data: items }, { data: events }, { data: names }] = await Promise.all([
    supabase.from("order_items").select("id,title,selection,brief,price,lead_days,spec_snapshot,offering_id").eq("order_id", id),
    supabase.from("order_events").select("id,from_status,to_status,note,created_at,actor_id").eq("order_id", id).order("created_at"),
    supabase.rpc("org_display_names", { p_ids: [o.buyer_org_id, o.vendor_org_id] }),
  ]);
  const name = new Map(((names ?? []) as { id: string; name: string }[]).map((n) => [n.id, n.name]));
  const side = o.vendor_org_id === ws.id ? "vendor" : "buyer";
  const canAct = side === "vendor" ? can("orders.manage") : can("orders.purchase") || o.buyer_user_id === profile.id;
  const moves = canAct ? nextStatuses(o.status, side) : [];
  const t = await getTranslations("orders");
  const tf = await getTranslations("files");
  const format = await getFormatter();
  const tp = await getTranslations("promo");
  const canAttach = canAct && !["declined", "cancelled"].includes(o.status);
  const money = (a: number) => <span dir="ltr">{shekel(a, locale)}</span>;
  const ts = await getTranslations("social");
  const tfe = await getTranslations("feed");
  const { data: review } = await supabase.from("reviews").select("id,rating,body,vendor_reply,hidden,created_at").eq("order_id", o.id).maybeSingle();
  const canReview = side === "buyer" && o.status === "completed" && !review && (can("orders.purchase") || o.buyer_user_id === profile.id);
  const back = `/app/${ws.slug}/orders/${o.id}`;

  return (
    <div className="mx-auto max-w-5xl">
      <Link href={`/app/${ws.slug}/orders?tab=${side === "vendor" ? "sales" : "purchases"}`} className="text-sm font-semibold text-tunnel hover:underline">← {t("title")}</Link>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4 border-b-2 border-ink pb-5">
        <div>
          <h1 className="display text-5xl" dir="ltr">{o.number}</h1>
          <p className="mt-2 text-ink-soft">{side === "vendor" ? t("from") : t("vendor")}: <strong className="text-ink">{name.get(side === "vendor" ? o.buyer_org_id : o.vendor_org_id)}</strong>
            {" · "}{format.dateTime(new Date(o.created_at), { dateStyle: "medium", timeStyle: "short" })}</p>
        </div>
        <StatusPill status={STATUS_TONE[o.status]}>{t(`status_${o.status}`)}</StatusPill>
      </div>

      <div className="mt-8 grid gap-10 lg:grid-cols-[1.4fr_1fr]">
        <div className="grid content-start gap-8">
          <section>
            <h2 className="text-xl font-extrabold">{t("items")}</h2>
            <ul className="mt-3 divide-y divide-line border-y border-line">
              {(items ?? []).map((i) => (
                <li key={i.id} className="py-4">
                  <div className="flex justify-between gap-3"><span className="font-bold">{i.title}</span>{money(i.price)}</div>
                  <ul className="mt-2 flex flex-wrap gap-1.5 text-sm">
                    {describeSelection(i.selection as Parameters<typeof describeSelection>[0], (i.spec_snapshot ?? {}) as SpecSnapshot, locale,
                      { quantity: t("specQuantity"), size: t("specSize"), yes: t("specYes"), date: t("specDate"), period: t("specPeriod"), site: t("specSite"), print: t("specPrint"), install: t("specInstall") }).map((s) => (
                      <li key={s.label} className="rounded-full bg-sheet px-2.5 py-1 ring-1 ring-line"><span className="text-ink-soft">{s.label}:</span> {s.value}</li>
                    ))}
                  </ul>
                  {Object.keys(i.brief ?? {}).length > 0 && (
                    <details className="mt-3 text-sm"><summary className="cursor-pointer font-semibold text-tunnel">{t("brief")}</summary>
                      <dl className="mt-2 grid gap-2">
                        {describeBrief(i.brief as Record<string, unknown>, (i.spec_snapshot ?? {}) as SpecSnapshot, locale).map((b) => (
                          <div key={b.label}><dt className="text-ink-soft">{b.label}</dt><dd className="whitespace-pre-line font-medium" dir="auto">{b.value}</dd></div>
                        ))}
                      </dl></details>
                  )}
                </li>
              ))}
            </ul>
          </section>
          {side === "vendor" && can("orders.manage") && !["completed", "cancelled", "declined", "delivered", "shipped"].includes(o.status) && <InfoRequestForm orderId={o.id} />}
          {side === "vendor" && <OrderWork ws={ws} order={o} locale={locale} canManage={can("projects.manage")} />}
          <OrderVersions order={o.id} side={side} />
          {(await hasBrandCenter()) && <OrderBrandFiles orderId={o.id} buyerOrgId={o.buyer_org_id} side={side === "vendor" ? "vendor" : "buyer"} open={!["declined", "cancelled", "completed"].includes(o.status)} />}
          <section aria-labelledby="files">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="files" className="text-xl font-extrabold">{tf("title")}</h2>
              <p className="text-sm text-ink-soft">{side === "vendor" ? tf("vendorHint") : tf("buyerHint")}</p>
            </div>
            <div className="mt-3"><FileList entityType="order" entityId={o.id} orgNames={Object.fromEntries(name)} fixRequests={side === "vendor" && !["completed", "cancelled", "declined"].includes(o.status)} /></div>
            {canAttach && (
              <div className="mt-4">
                <FileUploader target={{ orgId: ws.id, entityType: "order", entityId: o.id }}
                  purposes={side === "vendor" ? (o.source === "outdoor" ? ["evidence", "general"] : ["proof", "deliverable", "general"]) : ["print_file", "reference", "general"]} />
              </div>
            )}
          </section>
          {(review || canReview) && (
            <section aria-labelledby="review" className="rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line">
              <h2 id="review" className="text-xl font-extrabold">{review ? (side === "buyer" ? ts("yourReview") : ts("reviews")) : ts("rateTitle")}</h2>
              {review ? (
                <div className="mt-3 grid gap-3">
                  <Stars value={review.rating} label={ts("stars", { n: review.rating })} />
                  {review.body && <p className="whitespace-pre-line">{review.body}</p>}
                  {review.vendor_reply ? (
                    <div className="border-s-2 border-tunnel ps-4"><p className="text-sm font-semibold text-ink-soft">{ts("vendorReply")}</p><p className="whitespace-pre-line">{review.vendor_reply}</p></div>
                  ) : side === "vendor" && can("orders.manage") && <ReviewReplyForm review={review.id} back={back} />}
                </div>
              ) : (
                <><p className="mt-1 text-ink-soft">{ts("rateIntro")}</p><div className="mt-4"><ReviewForm order={o.id} back={back} /></div></>
              )}
            </section>
          )}
          <section>
            <h2 className="text-xl font-extrabold">{t("timeline")}</h2>
            <div className="mt-3"><OrderTimeline events={events ?? []} /></div>
          </section>
        </div>

        <aside className="grid content-start gap-6">
          <dl className="grid grid-cols-[1fr_auto] gap-y-2 rounded-[var(--radius-panel)] bg-sheet p-5 ring-1 ring-line">
            {!!o.discount && (<><dt className="text-wine">{tp("discount")}</dt><dd className="text-wine">−{money(o.discount)}</dd></>)}
            <dt>{t("subtotal")}</dt><dd>{money(o.subtotal)}</dd>
            {o.shipping > 0 && (<><dt>{t("shippingFee")}</dt><dd>{money(o.shipping)}</dd></>)}
            <dt>{o.vat_exempt ? t("vatExempt") : t("vat")}</dt><dd>{money(o.vat)}</dd>
            <dt className="border-t border-line pt-2 font-extrabold">{t("total")}</dt><dd className="border-t border-line pt-2 font-extrabold">{money(o.total)}</dd>
            {side === "vendor" && can("finance.view") && (<><dt className="text-sm text-ink-soft">{t("commission", { pct: o.commission_bps / 100 })}</dt><dd className="text-sm text-ink-soft">{money(o.commission)}</dd></>)}
            <dt className="text-sm text-ink-soft">{t("payment")}</dt><dd className="text-sm">{t(`pay_${o.payment_status}`)}</dd>
          </dl>
          <dl className="grid gap-1 text-[0.95rem]">
            <dt className="font-semibold">{t("fulfillment")}</dt><dd>{t(`ful_${o.fulfillment}`)} · {t("leadDays", { count: o.lead_days })}</dd>
            {o.shipping_address && <dd className="text-ink-soft">{[o.shipping_address.street, o.shipping_address.city, o.shipping_address.zip].filter(Boolean).join(", ")} <span dir="ltr">{o.shipping_address.phone}</span></dd>}
            {o.buyer_note && (<><dt className="mt-3 font-semibold">{t("noteToVendor")}</dt><dd className="whitespace-pre-line">{o.buyer_note}</dd></>)}
          </dl>
          <OrderStages order={o.id} side={side} canMove={side === "vendor" && can("orders.manage")} fulfillment={o.fulfillment} status={o.status} />
          <OrderActions orderId={o.id} moves={moves} outdoor={o.source === "outdoor"} />
          {(await hasPayments()) && (side === "vendor"
            ? <VendorPayment orderId={o.id} canManage={can("finance.manage") || can("orders.manage")} />
            : canAct && <CustomerPayment orderId={o.id} status={o.status} />)}
          <div className="grid gap-2 border-t border-line pt-5">
            {side === "buyer" && ["completed", "delivered"].includes(o.status) && (items ?? []).some((i) => i.offering_id) && (
              <form action={orderAgain}><input type="hidden" name="order" value={o.id} />
                <button className={buttonClass("primary", "md", "w-full")}>{tfe("againCta")}</button></form>
            )}
            <form action={openOrderChat}>
              <input type="hidden" name="order" value={o.id} /><input type="hidden" name="slug" value={ws.slug} />
              <button className={buttonClass("quiet", "md", "w-full")}>{ts("orderChat")}</button>
            </form>
            <Link href={`/app/${ws.slug}/support/new?order=${o.id}`} className="text-center text-sm font-semibold text-tunnel hover:underline">{ts("support")}</Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
