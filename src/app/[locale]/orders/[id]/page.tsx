import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { SiteHeader } from "@/components/site/header";
import { buttonClass } from "@/components/ui/button";
import { IconArrowBack, IconChat, IconCheck } from "@/components/ui/icons";
import { OrderActions } from "@/components/orders/order-actions";
import { ProofCard } from "@/components/orders/proof-card";
import { OrderTimeline } from "@/components/orders/timeline";
import { BriefEditor } from "@/components/orders/brief-info";
import type { BriefAnswers, BriefField } from "@/components/orders/brief-form";
import { FileList } from "@/components/files/file-list";
import { FileUploader } from "@/components/files/file-uploader";
import { ReviewForm } from "@/components/social/forms";
import { Stars } from "@/components/social/stars";
import { openCustomerChat } from "@/lib/actions/customer";
import { orderAgain } from "@/lib/actions/home";
import { buyerWorkspaces, stepOf, STEPS } from "@/lib/data/customer";
import { nextStatuses, type OrderStatus } from "@/lib/domain/order-flow";
import { describeSelection, type SpecSnapshot } from "@/lib/domain/order-item-text";
import { shekel } from "@/lib/domain/pricing";
import { categoryArt, mediaUrl } from "@/lib/media";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { hasPayments } from "@/lib/data/features";
import { CustomerPayment } from "@/components/payments/sections";
import { OrderStages } from "@/components/orders/order-stages";
import { OrderVersions } from "@/components/orders/order-versions";
import { OrderBrandFiles } from "@/components/brand/order-brand";
import { ReviewPhotos } from "@/components/brand/review-photos";
import { hasBrandCenter } from "@/lib/data/features";

export const metadata: Metadata = { robots: { index: false } };

export default async function TrackOrder({ params }: { params: Promise<{ locale: Locale; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  await requireProfile(locale, `/orders/${id}`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ws = await buyerWorkspaces();
  const supabase = await createClient();
  const { data: o } = await supabase.from("orders").select("*").eq("id", id).in("buyer_org_id", ws.map((w) => w.id)).maybeSingle();
  if (!o) notFound();
  const [{ data: items }, { data: names }, { data: page }, { data: proofs }, { data: decisions, error: decisionsError }, { data: review }, { data: events }] = await Promise.all([
    supabase.from("order_items").select("id,title,selection,price,spec_snapshot,offering_id,category_id,brief,offerings(cover_path,kind)").eq("order_id", id),
    supabase.rpc("org_display_names", { p_ids: [o.vendor_org_id] }),
    supabase.from("vendor_pages").select("logo_path").eq("org_id", o.vendor_org_id).maybeSingle(),
    supabase.from("file_assets").select("id,name,created_at").eq("entity_type", "order").eq("entity_id", id).eq("purpose", "proof").is("deleted_at", null).order("created_at", { ascending: false }),
    supabase.from("proof_decisions").select("file_id,decision,created_at").eq("order_id", id).order("created_at", { ascending: false }),
    supabase.from("reviews").select("*").eq("order_id", id).maybeSingle(),
    supabase.from("order_events").select("id,to_status,note,created_at").eq("order_id", id).order("created_at", { ascending: false }).limit(30),
  ]);
  const t = await getTranslations("app");
  const to = await getTranslations("orders");
  const ts = await getTranslations("social");
  const tf = await getTranslations("files");
  const format = await getFormatter();
  const vendorName = ((names ?? []) as { name: string }[])[0]?.name ?? "—";
  const logo = mediaUrl(page?.logo_path);
  const step = stepOf(o.status);
  const latestProof = (proofs ?? [])[0] as { id: string; name: string } | undefined;
  const decided = (decisions ?? []).find((d) => d.file_id === latestProof?.id) as { decision: string } | undefined;
  const open = !["declined", "cancelled", "completed"].includes(o.status);
  const moves = nextStatuses(o.status as OrderStatus, "buyer");
  const buyer = ws.find((w) => w.id === o.buyer_org_id)!;
  const reason = (events ?? []).find((e) => e.to_status === o.status && e.note && !/^(payment|file|proof|work):/.test(e.note))?.note;
  const money = (a: number) => <span dir="ltr">{shekel(a, locale)}</span>;
  // 9.9: the customer completes the brief while the order is being prepared; a business request is shown on top
  const editable = ["pending_vendor", "accepted", "in_production"].includes(o.status);
  const sorted = [...(events ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const lastAsk = sorted.filter((e) => e.note?.startsWith("brief:info_requested:")).pop();
  const answered = lastAsk && sorted.some((e) => e.note === "brief:updated" && e.created_at > lastAsk.created_at);
  const infoAsked = editable && !!lastAsk && !answered;
  const infoNote = lastAsk?.note?.split("\n").slice(1).join("\n") ?? "";
  const tbi = await getTranslations("briefInfo");
  const tinv = await getTranslations("inventory");
  const digitalItems = (items ?? []).filter((i) => i.offering_id && (i as { offerings?: { kind?: string } | null }).offerings?.kind === "digital");
  const released = ["ready", "shipped", "delivered", "completed"].includes(o.status);
  const briefs = new Map<string, BriefField[]>();
  if (editable) await Promise.all((items ?? []).map(async (i) => {
    const { data: tpl } = await supabase.rpc("brief_for_category", { p_category: (i as { category_id: string }).category_id });
    briefs.set(i.id, ((tpl as { fields?: BriefField[] } | null)?.fields ?? []));
  }));
  // steps the business opened for this order (counts only; internal tasks stay private)
  const { data: progress } = await supabase.rpc("order_progress", { p_order: o.id });
  const prog = progress as { total: number; done: number } | null;
  const tw = await getTranslations("work");
  const tw2 = await getTranslations("promo");
  const payments = await hasPayments();

  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-3xl px-5 pt-5 pb-24 sm:px-8 sm:pt-8">
        <Link href="/orders" className="inline-flex items-center gap-1 text-sm font-semibold text-tunnel hover:underline"><IconArrowBack className="size-4" />{t("backToOrders")}</Link>

        {/* Status */}
        <section className={`mt-4 rounded-[20px] p-5 ring-1 sm:p-7 ${step < 0 ? "bg-wine-tint/60 ring-wine/20" : "bg-paper ring-line"}`}>
          <div className="flex items-center gap-3">
            {logo
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={logo} alt="" className="size-12 rounded-[14px]" />
              : <span aria-hidden className="grid size-12 place-items-center rounded-[14px] bg-mist text-lg font-bold">{vendorName[0]}</span>}
            <div className="min-w-0">
              <p className="truncate font-bold">{vendorName}</p>
              <p className="text-sm text-ink-soft">{t("orderNo", { number: o.number })} · {format.dateTime(new Date(o.created_at), { dateStyle: "medium" })}</p>
            </div>
          </div>
          <h1 className={`mt-5 text-[clamp(1.8rem,6vw,2.6rem)] font-extrabold leading-tight ${step < 0 ? "text-wine" : "text-ink"}`}>{t(`st_${o.status}`)}</h1>
          <p className="mt-1 text-ink-soft">{t(`sd_${o.status}`)}</p>
          {reason && <p className="mt-3 rounded-[14px] bg-paper p-3 whitespace-pre-line">{reason}</p>}
          {step >= 0 && (
            <ol className="mt-6 grid grid-cols-5 gap-1.5" aria-label={t("track")}>
              {STEPS.map((s, i) => (
                <li key={s} className="grid gap-1.5" aria-current={i === step ? "step" : undefined}>
                  <span className={`h-1.5 rounded-full ${i <= step ? "bg-tunnel" : "bg-line"}`} />
                  <span className={`flex items-center gap-0.5 text-[0.72rem] font-semibold sm:text-xs ${i <= step ? "text-ink" : "text-ink-soft"}`}>
                    {i < step && <IconCheck className="size-3.5 text-tunnel" />}{t(`step_${s}`)}
                  </span>
                </li>
              ))}
            </ol>
          )}
          {prog && prog.total > 0 && !["completed", "declined", "cancelled"].includes(o.status) && (
            <p className="mt-4 rounded-[14px] bg-cream px-4 py-3 text-sm font-semibold">{tw("customerProgress", { done: prog.done, total: prog.total })}</p>
          )}
        </section>

        <div className="mt-5 grid gap-5">
          <OrderStages order={o.id} side="buyer" canMove={false} fulfillment={o.fulfillment} status={o.status} />
          <OrderVersions order={o.id} side="buyer" />
          {latestProof && !decided && open && !decisionsError && <ProofCard order={o.id} file={latestProof.id} fileName={latestProof.name} />}
          {latestProof && decided && (
            <p className={`rounded-[18px] p-4 font-semibold ${decided.decision === "approved" ? "bg-ok/10 text-ok" : "bg-wine-tint text-wine"}`}>
              {decided.decision === "approved" ? t("proofApproved") : t("proofChanges")}: <bdi>{latestProof.name}</bdi>
            </p>
          )}

          {/* Primary actions */}
          <div className="grid gap-2 sm:grid-cols-2">
            <form action={openCustomerChat}><input type="hidden" name="order" value={o.id} />
              <button className={buttonClass("primary", "lg", "w-full")}><IconChat className="size-5" />{t("chat")}</button></form>
            {["completed", "delivered"].includes(o.status) && (items ?? []).some((i) => i.offering_id) && (
              <form action={orderAgain}><input type="hidden" name="order" value={o.id} />
                <button className={buttonClass("quiet", "lg", "w-full")}>{(await getTranslations("feed"))("againCta")}</button></form>
            )}
          </div>
          {moves.length > 0 && <OrderActions orderId={o.id} moves={moves} outdoor={o.source === "outdoor"} />}

          {/* What was ordered */}
          {infoAsked && (
            <p role="status" className="rounded-[20px] bg-[#D7EFFF] p-4 text-[#351E28]" data-testid="info-banner"><span className="font-bold">{tbi("infoBanner")}</span> <span className="whitespace-pre-line" dir="auto">{infoNote}</span></p>
          )}
          <section aria-labelledby="items" className="rounded-[24px] bg-paper p-5 ring-1 ring-line">
            <h2 id="items" className="text-lg font-extrabold">{t("whatOrdered")}</h2>
            <ul className="mt-3 grid gap-4">
              {(items ?? []).map((i) => {
                const img = mediaUrl((i as { offerings?: { cover_path?: string | null } | null }).offerings?.cover_path) ?? categoryArt("print");
                return (
                  <li key={i.id} className="grid grid-cols-[4rem_minmax(0,1fr)_auto] items-start gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img} alt="" className="size-16 rounded-[12px] bg-cream object-cover" />
                    <div className="min-w-0">
                      <p className="font-bold">{i.title}</p>
                      <p className="text-sm text-ink-soft">
                        {describeSelection(i.selection as Parameters<typeof describeSelection>[0], (i.spec_snapshot ?? {}) as SpecSnapshot, locale,
                          { quantity: to("specQuantity"), size: to("specSize"), yes: to("specYes"), date: to("specDate"), period: to("specPeriod"), site: to("specSite"), print: to("specPrint"), install: to("specInstall") }).map((s) => `${s.label}: ${s.value}`).join(" · ")}
                      </p>
                    </div>
                    <span className="font-bold">{money(i.price)}</span>
                    {editable && (briefs.get(i.id)?.length ?? 0) > 0 && (
                      <div className="col-span-3"><BriefEditor itemId={i.id} fields={briefs.get(i.id)!} initial={(i.brief ?? {}) as BriefAnswers} open={infoAsked} /></div>
                    )}
                  </li>
                );
              })}
            </ul>
            <dl className="mt-4 grid grid-cols-[1fr_auto] gap-y-1 border-t border-line pt-3 text-[0.95rem]">
              {!!(o as { discount?: number }).discount && (<><dt className="text-wine">{tw2("discount")}</dt><dd className="text-wine">−{money((o as { discount?: number }).discount!)}</dd></>)}
              <dt className="text-ink-soft">{to("subtotal")}</dt><dd>{money(o.subtotal)}</dd>
              {o.shipping > 0 && (<><dt className="text-ink-soft">{to("shippingFee")}</dt><dd>{money(o.shipping)}</dd></>)}
              <dt className="text-ink-soft">{o.vat_exempt ? to("vatExempt") : to("vat")}</dt><dd>{money(o.vat)}</dd>
              <dt className="text-lg font-extrabold">{t("total")}</dt><dd className="text-lg font-extrabold">{money(o.total)}</dd>
            </dl>
            {!payments && <p className="mt-3 rounded-[12px] bg-cream p-3 text-sm text-ink-soft">{t("payNote")}</p>}
          </section>
          {digitalItems.length > 0 && (
            <section aria-labelledby="dl" className="rounded-[24px] bg-paper p-5 ring-1 ring-line" data-testid="downloads">
              <h2 id="dl" className="text-lg font-extrabold">{tinv("downloads")}</h2>
              {released ? (
                <div className="mt-3 grid gap-4">{await Promise.all(digitalItems.map(async (i) => (
                  <div key={i.id}><p className="mb-2 font-semibold">{i.title}</p><FileList entityType="offering" entityId={i.offering_id!} emptyText={tinv("noFiles")} /></div>)))}</div>
              ) : <p className="mt-2 text-sm text-ink-soft">{tinv("downloadsWait")}</p>}
            </section>
          )}
          {payments && <CustomerPayment orderId={o.id} status={o.status} />}

          {/* Files */}
          <section aria-labelledby="files" className="rounded-[24px] bg-paper p-5 ring-1 ring-line">
            <h2 id="files" className="text-lg font-extrabold">{t("yourFiles")}</h2>
            <p className="mt-1 text-sm text-ink-soft">{t("uploadHint")}</p>
            <div className="mt-3"><FileList entityType="order" entityId={o.id} orgNames={{ [o.buyer_org_id]: buyer.name, [o.vendor_org_id]: vendorName }} emptyText={tf("empty")} /></div>
            {open && <div className="mt-4"><FileUploader target={{ orgId: o.buyer_org_id, entityType: "order", entityId: o.id }} purposes={["print_file", "reference", "general"]} /></div>}
          </section>

          {(await hasBrandCenter()) && <OrderBrandFiles orderId={o.id} buyerOrgId={o.buyer_org_id} side="buyer" open={open} />}

          {/* Review */}
          {o.status === "completed" && (
            <section aria-labelledby="review" className="rounded-[20px] p-5 ring-1 ring-line">
              <h2 id="review" className="text-lg font-extrabold">{review ? ts("yourReview") : ts("rateTitle")}</h2>
              {review ? (
                <div className="mt-2 grid gap-2">
                  <Stars value={review.rating} label={ts("stars", { n: review.rating })} />
                  {review.body && <p className="whitespace-pre-line">{review.body}</p>}
                  {review.vendor_reply && <p className="border-s-[3px] border-wine ps-3 text-[0.95rem]"><span className="font-semibold">{ts("vendorReply")}:</span> {review.vendor_reply}</p>}
                  {"photos" in review && <ReviewPhotos reviewId={review.id} orgId={o.buyer_org_id} photos={(review.photos as string[] | null) ?? []} />}
                </div>
              ) : <div className="mt-3"><ReviewForm order={o.id} back={`/orders/${o.id}`} /></div>}
            </section>
          )}

          {(events ?? []).length > 0 && (
            <details className="rounded-[24px] bg-paper p-5 ring-1 ring-line" open>
              <summary className="cursor-pointer text-lg font-extrabold">{to("timeline")}</summary>
              <div className="mt-3"><OrderTimeline events={events ?? []} tone="wine" hideEvidence={o.source === "outdoor"} /></div>
            </details>
          )}

          <p className="text-center text-sm text-ink-soft">
            {t("help")} <Link href={`/app/${buyer.slug}/support/new?order=${o.id}`} className="font-semibold text-tunnel underline">{ts("support")}</Link>
          </p>
        </div>
      </main>
    </>
  );
}
