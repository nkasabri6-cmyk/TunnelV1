"use client";
import { useActionState, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { saveSite, type SiteState } from "@/lib/actions/outdoor";
import { browserClient } from "@/lib/supabase/browser";
import { portfolioUrl } from "@/lib/data/portfolio";
import { typeName, type SiteType } from "@/lib/domain/outdoor";
import { SelectField, TextArea, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { Notice } from "@/components/ui/notice";

export type SiteRow = {
  id: string; code: string; name: string; type_key: string; city: string; address: string | null; lat: number | null; lng: number | null; facing: string | null;
  width_cm: number | null; height_cm: number | null; lit: boolean; slots: number; slot_seconds: number | null; hours: string | null; price_week: number; price_month: number | null;
  min_days: number; print_fee: number; install_fee: number; images: string[]; description: string | null; status: string; listed: boolean;
  monthly_cost: number; landowner: string | null; permit_until: string | null; notes: string | null;
};
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const nis = (a: number | null | undefined) => (a === null || a === undefined ? "" : String(a / 100));

/** Add or edit a site: public details, prices, photos, and internal data (cost, landowner, permit) that customers never see. */
export function SiteForm({ orgId, slug, types, site }: { orgId: string; slug: string; types: SiteType[]; site?: SiteRow }) {
  const t = useTranslations("outdoorBiz");
  const to = useTranslations("outdoor");
  const te = useTranslations("errors");
  const locale = useLocale();
  const [state, action] = useActionState<SiteState, FormData>(saveSite, null);
  const [images, setImages] = useState<string[]>(site?.images ?? []);
  const [busy, setBusy] = useState(0);
  const [upErr, setUpErr] = useState(false);
  const [gps, setGps] = useState<{ lat: string; lng: string }>({ lat: site?.lat?.toString() ?? "", lng: site?.lng?.toString() ?? "" });
  const input = useRef<HTMLInputElement>(null);

  async function upload(files: FileList | null) {
    setUpErr(false);
    for (const f of Array.from(files ?? []).slice(0, 12 - images.length)) {
      const ext = TYPES[f.type]; if (!ext || f.size > 8 * 1024 * 1024) { setUpErr(true); continue; }
      const path = `${orgId}/${crypto.randomUUID()}.${ext}`;
      setBusy((n) => n + 1);
      const { error } = await browserClient().storage.from("portfolio").upload(path, f, { contentType: f.type, upsert: false });
      setBusy((n) => n - 1);
      if (error) setUpErr(true); else setImages((x) => [...x, path]);
    }
    if (input.current) input.current.value = "";
  }
  const locate = () => navigator.geolocation?.getCurrentPosition((p) => setGps({ lat: p.coords.latitude.toFixed(6), lng: p.coords.longitude.toFixed(6) }), () => setUpErr(true), { enableHighAccuracy: true, timeout: 10000 });
  const card = "grid gap-4 rounded-[20px] bg-paper p-5 ring-1 ring-line";
  const field = state?.result?.field as string | undefined;

  return (
    <form action={action} className="grid gap-6">
      {state?.error && <Notice tone="bad">{state.error === "validation" && field ? t("fieldError", { field: t.has(`f_${field}`) ? t(`f_${field}`) : field }) : t.has(state.error) ? t(state.error) : te(state.error)}</Notice>}
      {state?.ok && <Notice tone="ok">{t("saved")}</Notice>}
      <input type="hidden" name="org" value={orgId} /><input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={site?.id ?? ""} />
      {images.map((i) => <input key={i} type="hidden" name="images" value={i} />)}

      <section className={card}>
        <h2 className="text-lg font-extrabold">{t("secDetails")}</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField name="code" label={t("f_code")} defaultValue={site?.code} required dir="ltr" maxLength={24} hint={t("codeHint")} />
          <div className="sm:col-span-2"><TextField name="name" label={t("f_name")} defaultValue={site?.name} required minLength={2} maxLength={120} /></div>
          <SelectField name="type_key" label={to("type")} defaultValue={site?.type_key ?? "billboard"}>{types.map((x) => <option key={x.key} value={x.key}>{typeName(x, locale)}</option>)}</SelectField>
          <TextField name="city" label={to("city")} defaultValue={site?.city} required maxLength={60} />
          <TextField name="address" label={t("f_address")} defaultValue={site?.address ?? ""} maxLength={200} />
          <TextField name="lat" label={t("f_lat")} value={gps.lat} onChange={(e) => setGps({ ...gps, lat: e.target.value })} inputMode="decimal" dir="ltr" />
          <TextField name="lng" label={t("f_lng")} value={gps.lng} onChange={(e) => setGps({ ...gps, lng: e.target.value })} inputMode="decimal" dir="ltr" />
          <button type="button" onClick={locate} className="h-12 self-end rounded-full px-4 text-sm font-semibold ring-1 ring-line hover:ring-ink">{t("useMyLocation")}</button>
          <TextField name="facing" label={to("facing")} defaultValue={site?.facing ?? ""} maxLength={80} />
          <TextField name="width_cm" type="number" label={t("f_width_cm")} defaultValue={site?.width_cm ?? ""} min={30} max={10000} />
          <TextField name="height_cm" type="number" label={t("f_height_cm")} defaultValue={site?.height_cm ?? ""} min={30} max={10000} />
        </div>
        <label className="flex items-center gap-3"><input type="checkbox" name="lit" defaultChecked={site?.lit} className="size-5 accent-[var(--color-tunnel)]" />{to("lit")}</label>
        <TextArea name="description" label={t("f_description")} defaultValue={site?.description ?? ""} rows={3} maxLength={2000} hint={t("descHint")} />
      </section>

      <section className={card}>
        <h2 className="text-lg font-extrabold">{t("secScreen")}</h2>
        <p className="-mt-2 text-sm text-ink-soft">{t("screenHint")}</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField name="slots" type="number" label={t("f_slots")} defaultValue={site?.slots ?? 1} min={1} max={60} required />
          <TextField name="slot_seconds" type="number" label={t("f_slot_seconds")} defaultValue={site?.slot_seconds ?? ""} min={5} max={120} />
          <TextField name="hours" label={to("hours")} defaultValue={site?.hours ?? ""} maxLength={60} placeholder="06:00–24:00" />
        </div>
      </section>

      <section className={card}>
        <h2 className="text-lg font-extrabold">{t("secPrices")}</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField name="price_week" type="number" label={t("f_price_week")} defaultValue={nis(site?.price_week)} min={1} step="any" required />
          <TextField name="price_month" type="number" label={t("f_price_month")} defaultValue={nis(site?.price_month)} min={1} step="any" hint={t("monthHint")} />
          <TextField name="min_days" type="number" label={t("f_min_days")} defaultValue={site?.min_days ?? 7} min={1} max={365} required />
          <TextField name="print_fee" type="number" label={t("f_print_fee")} defaultValue={nis(site?.print_fee ?? 0)} min={0} step="any" />
          <TextField name="install_fee" type="number" label={t("f_install_fee")} defaultValue={nis(site?.install_fee ?? 0)} min={0} step="any" />
        </div>
      </section>

      <section className={card}>
        <h2 className="text-lg font-extrabold">{t("secPhotos")}</h2>
        <div className="flex flex-wrap gap-3">
          {images.map((i) => (
            <div key={i} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={portfolioUrl(i)} alt="" className="h-24 w-32 rounded-[12px] object-cover ring-1 ring-line" />
              <button type="button" aria-label={t("removePhoto")} onClick={() => setImages((x) => x.filter((y) => y !== i))} className="absolute end-1 top-1 grid size-7 place-items-center rounded-full bg-paper text-sm shadow">×</button>
            </div>
          ))}
          <label className="grid h-24 w-32 cursor-pointer place-items-center rounded-[12px] text-center text-sm font-semibold text-tunnel ring-1 ring-dashed ring-line hover:ring-ink">
            {busy ? t("uploading") : t("addPhotos")}
            <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" multiple className="sr-only" onChange={(e) => upload(e.target.files)} />
          </label>
        </div>
        {upErr && <p className="text-sm text-wine">{t("uploadError")}</p>}
      </section>

      <section className={`${card} bg-mist`}>
        <h2 className="text-lg font-extrabold">{t("secInternal")}</h2>
        <p className="-mt-2 text-sm text-ink-soft">{t("internalHint")}</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField name="monthly_cost" type="number" label={t("f_monthly_cost")} defaultValue={nis(site?.monthly_cost ?? 0)} min={0} step="any" />
          <TextField name="landowner" label={t("f_landowner")} defaultValue={site?.landowner ?? ""} maxLength={120} />
          <TextField name="permit_until" type="date" label={t("f_permit_until")} defaultValue={site?.permit_until ?? ""} />
        </div>
        <TextArea name="notes" label={t("f_notes")} defaultValue={site?.notes ?? ""} rows={2} maxLength={2000} />
      </section>

      <section className={card}>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField name="status" label={t("status")} defaultValue={site?.status ?? "draft"}>{["draft", "active", "maintenance", "retired"].map((s) => <option key={s} value={s}>{t(`st_${s}`)}</option>)}</SelectField>
          <label className="flex items-center gap-3 self-end pb-3"><input type="checkbox" name="listed" defaultChecked={site?.listed ?? true} className="size-5 accent-[var(--color-tunnel)]" />{t("f_listed")}</label>
        </div>
        <SubmitButton size="lg" disabled={busy > 0} className="justify-self-start">{site ? t("saveSite") : t("createSite")}</SubmitButton>
      </section>
    </form>
  );
}
