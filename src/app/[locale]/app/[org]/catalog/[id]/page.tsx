import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { OfferingEditor } from "@/components/catalog/offering-editor";
import { RevisionsForm } from "@/components/orders/revisions-form";
import { hasPackages, hasVersions } from "@/lib/data/features";
import { PackageTermsForm } from "@/components/catalog/package-terms-form";
import { BlockDayForm, BookingSettings } from "@/components/booking/settings";
import { unblockDay } from "@/lib/actions/booking";
import { hasBooking } from "@/lib/data/features";
import { buttonClass } from "@/components/ui/button";
import { deleteOffering } from "@/lib/actions/catalog";
import { getCategoryTree } from "@/lib/data/catalog";
import { localName } from "@/lib/domain/localized";
import { offeringConfigSchema } from "@/lib/domain/pricing";
import { requireWorkspace } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export default async function EditOffering({ params }: { params: Promise<{ locale: Locale; org: string; id: string }> }) {
  const { locale, org, id } = await params;
  setRequestLocale(locale);
  const { ws, can } = await requireWorkspace(locale, org);
  if (!can("catalog.manage") || !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const { data: f } = await supabase.from("offerings").select("*").eq("id", id).eq("org_id", ws.id).maybeSingle();
  if (!f) notFound();
  const { data: orgRow } = await supabase.from("organizations").select("vat_exempt").eq("id", ws.id).single();
  const t = await getTranslations("catalog");
  const tree = await getCategoryTree();
  const categories = tree.flatMap((top) => top.children.map((c) => ({ id: c.id, label: `${localName(top, locale)} / ${localName(c, locale)}` })));
  const cfg = offeringConfigSchema.parse(f.config);
  const booking = await hasBooking();
  const { data: blocks } = booking ? await supabase.from("booking_blocks").select("id,day,note,offering_id").eq("org_id", ws.id).or(`offering_id.is.null,offering_id.eq.${f.id}`).gte("day", new Date().toISOString().slice(0, 10)).order("day") : { data: [] };
  const tb = await getTranslations("booking");
  const format = await getFormatter();

  return (
    <div className="mx-auto max-w-[1400px]">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <Link href={`/app/${ws.slug}/catalog`} className="text-sm font-semibold text-tunnel hover:underline">← {t("title_page")}</Link>
        <span className="flex gap-2">
          {f.status === "published" && ws.vendor_status === "approved" && (
            <Link href={`/v/${ws.slug}/${f.slug}`} className={buttonClass("ghost", "sm")} target="_blank">{t("viewPublic")}</Link>
          )}
          {f.status === "draft" && (
            <form action={deleteOffering}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="org_slug" value={ws.slug} />
              <button className={buttonClass("danger", "sm")}>{t("deleteDraft")}</button></form>
          )}
        </span>
      </div>
      <OfferingEditor
        orgSlug={ws.slug}
        status={f.status}
        vendorApproved={ws.vendor_status === "approved"}
        vatExempt={!!orgRow?.vat_exempt}
        categories={categories}
        initial={{
          id: f.id, title: f.title, slug: f.slug, summary: f.summary ?? "", description: f.description ?? "", category_id: f.category_id,
          kind: f.kind, lead_time_days: f.lead_time_days, fulfillment: { pickup: true, shipping: false, digital: false, ...f.fulfillment },
          shipping_fee: f.shipping_fee, translations: f.translations ?? {}, config: cfg,
        }}
      />
      {f.kind === "subscription" && (await hasPackages()) && (
        <section aria-labelledby="pkg" className="mt-10 rounded-[20px] bg-paper p-5 ring-1 ring-line">
          <h2 id="pkg" className="text-xl font-extrabold">{(await getTranslations("packages"))("title")}</h2>
          <p className="mt-1 text-sm text-ink-soft">{(await getTranslations("packages"))("intro")}</p>
          <div className="mt-4"><PackageTermsForm id={f.id} value={f.package_terms ?? null} /></div>
        </section>
      )}
      {f.kind !== "physical" && (await hasVersions()) && (
        <section aria-labelledby="revs" className="mt-10 rounded-[20px] bg-paper p-5 ring-1 ring-line">
          <h2 id="revs" className="text-xl font-extrabold">{(await getTranslations("versions"))("includedTitle")}</h2>
          <div className="mt-3"><RevisionsForm id={f.id} value={f.revisions ?? null} /></div>
        </section>
      )}
      {booking && cfg.pricing.mode !== "quote" && (
        <section aria-labelledby="booking" className="mt-10 grid gap-6 rounded-[20px] bg-paper p-5 ring-1 ring-line lg:grid-cols-2">
          <div>
            <h2 id="booking" className="text-xl font-extrabold">{tb("title")}</h2>
            <p className="mt-1 text-ink-soft">{tb("intro")}</p>
            <div className="mt-4"><BookingSettings id={f.id} initial={{ enabled: !!cfg.booking?.enabled, capacity: cfg.booking?.capacity ?? 1, min_notice_days: cfg.booking?.min_notice_days ?? 1, horizon_days: cfg.booking?.horizon_days ?? 90, weekdays: cfg.booking?.weekdays ?? [0, 1, 2, 3, 4, 5] }} /></div>
          </div>
          <div>
            <h3 className="text-lg font-extrabold">{tb("blocked")}</h3>
            {(blocks ?? []).length === 0 ? <p className="mt-2 text-ink-soft">{tb("noBlocks")}</p> : (
              <ul className="mt-2 divide-y divide-line">
                {(blocks ?? []).map((b) => (
                  <li key={b.id} className="flex items-center justify-between gap-3 py-2">
                    <span><span className="font-semibold">{format.dateTime(new Date(`${b.day}T00:00:00Z`), { dateStyle: "full", timeZone: "UTC" })}</span>
                      {b.note && <span className="text-sm text-ink-soft"> · {b.note}</span>}{b.offering_id && <span className="text-sm text-ink-soft"> · {tb("onlyThis")}</span>}</span>
                    <form action={unblockDay}><input type="hidden" name="id" value={b.id} /><button className={buttonClass("ghost", "sm")}>{tb("unblock")}</button></form>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-4"><BlockDayForm org={ws.id} offering={f.id} /></div>
          </div>
        </section>
      )}
    </div>
  );
}
