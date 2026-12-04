"use client";
import { useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { browserClient } from "@/lib/supabase/browser";
import { discardImages, savePortfolioItem } from "@/lib/actions/portfolio";
import { portfolioUrl, type PortfolioItem } from "@/lib/data/portfolio";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";

const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const MAX = 8 * 1024 * 1024;
const field = "w-full rounded-[var(--radius-field)] border border-line bg-sheet px-3.5 py-2.5 text-base focus:border-tunnel focus:outline-none focus:ring-2 focus:ring-tunnel/25";

export function PortfolioEditor({ orgId, slug, categories, item, network = false }: {
  orgId: string; slug: string; categories: { id: string; name: string }[]; item?: PortfolioItem & { video_url?: string | null; tags?: string[] }; network?: boolean;
}) {
  const t = useTranslations("portfolio");
  const tn = useTranslations("network");
  const router = useRouter();
  const [images, setImages] = useState<string[]>(item?.images ?? []);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const added = useRef<string[]>([]);
  const input = useRef<HTMLInputElement>(null);

  async function upload(files: FileList | null) {
    setError(null);
    for (const f of Array.from(files ?? [])) {
      if (images.length + uploading >= 12) { setError("tooMany"); break; }
      const ext = TYPES[f.type];
      if (!ext) { setError("type"); continue; }
      if (f.size > MAX) { setError("size"); continue; }
      const path = `${orgId}/${crypto.randomUUID()}.${ext}`;
      setUploading((n) => n + 1);
      const { error: e } = await browserClient().storage.from("portfolio").upload(path, f, { contentType: f.type, upsert: false });
      setUploading((n) => n - 1);
      if (e) { setError("upload"); continue; }
      added.current.push(path);
      setImages((xs) => [...xs, path]);
    }
    if (input.current) input.current.value = "";
  }

  function submit(form: FormData) {
    setError(null);
    start(async () => {
      const yr = Number(form.get("year")) || null;
      const res = await savePortfolioItem({
        orgId, slug, id: item?.id, title: String(form.get("title") ?? ""), description: String(form.get("description") ?? ""),
        categoryId: String(form.get("category") ?? ""), clientName: String(form.get("client") ?? ""), year: yr,
        images, published: form.get("published") === "on",
        ...(network ? { videoUrl: String(form.get("video") ?? "").trim(), tags: String(form.get("tags") ?? "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, 12) } : {}),
      });
      if (res?.error) {
        if (res.bad?.length) setImages((xs) => xs.filter((x) => !res.bad!.includes(x)));
        setError(res.error); return;
      }
      const removed = (item?.images ?? []).filter((x) => !images.includes(x));
      const unsaved = added.current.filter((x) => !images.includes(x));
      if (removed.length || unsaved.length) await discardImages(orgId, [...removed, ...unsaved]);
      router.push(`/app/${slug}/portfolio?saved=1`);
    });
  }

  const move = (i: number, d: -1 | 1) => setImages((xs) => { const ys = [...xs]; [ys[i], ys[i + d]] = [ys[i + d], ys[i]]; return ys; });

  return (
    // onSubmit (not a form action): a failed save must keep what the user typed
    <form onSubmit={(e) => { e.preventDefault(); submit(new FormData(e.currentTarget)); }} className="grid gap-5">
      <label className="grid gap-1.5"><span className="font-semibold">{t("titleField")}</span>
        <input name="title" required minLength={2} maxLength={120} defaultValue={item?.title} className={field} /></label>
      <label className="grid gap-1.5"><span className="font-semibold">{t("description")}</span>
        <textarea name="description" rows={4} maxLength={2000} defaultValue={item?.description ?? ""} className={field} /></label>
      <div className="grid gap-5 sm:grid-cols-3">
        <label className="grid gap-1.5 sm:col-span-1"><span className="font-semibold">{t("category")}</span>
          <select name="category" defaultValue={item?.category_id ?? ""} className={field}>
            <option value="">—</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></label>
        <label className="grid gap-1.5"><span className="font-semibold">{t("client")}</span>
          <input name="client" maxLength={120} defaultValue={item?.client_name ?? ""} className={field} /></label>
        <label className="grid gap-1.5"><span className="font-semibold">{t("year")}</span>
          <input name="year" type="number" inputMode="numeric" min={1990} max={2100} defaultValue={item?.year ?? ""} className={field} /></label>
      </div>
      {network && (
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1.5"><span className="font-semibold">{tn("video")}</span>
            <input name="video" type="url" dir="ltr" placeholder="https://" defaultValue={item?.video_url ?? ""} className={field} /></label>
          <label className="grid gap-1.5"><span className="font-semibold">{tn("tagsField")}</span>
            <input name="tags" maxLength={300} defaultValue={(item?.tags ?? []).join(", ")} className={field} /></label>
        </div>
      )}

      <fieldset className="grid gap-3">
        <legend className="font-semibold">{t("images")}</legend>
        <p className="text-sm text-ink-soft">{t("imagesHint")}</p>
        {images.length > 0 && (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {images.map((p, i) => (
              <li key={p} className="overflow-hidden rounded-[var(--radius-field)] bg-sheet ring-1 ring-line">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={portfolioUrl(p)} alt={t("imageN", { n: i + 1 })} className="aspect-[4/3] w-full object-cover" />
                <div className="flex items-center justify-between gap-1 px-2 py-1.5 text-sm">
                  {i === 0 ? <span className="font-semibold text-tunnel">{t("cover")}</span> : (
                    <button type="button" onClick={() => move(i, -1)} className="font-semibold text-tunnel hover:underline" aria-label={t("moveEarlier", { n: i + 1 })}>{t("earlier")}</button>
                  )}
                  <button type="button" onClick={() => setImages((xs) => xs.filter((x) => x !== p))} className="font-semibold text-bad hover:underline" aria-label={t("removeN", { n: i + 1 })}>{t("remove")}</button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <label className="grid cursor-pointer place-items-center gap-1 rounded-[var(--radius-panel)] border-2 border-dashed border-line px-4 py-6 text-center hover:border-tunnel">
          <span className="font-semibold text-tunnel">{uploading ? t("uploading", { n: uploading }) : t("addImages")}</span>
          <span className="text-sm text-ink-soft">{t("limits")}</span>
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={(e) => upload(e.target.files)} />
        </label>
      </fieldset>

      <label className="flex items-center gap-3"><input type="checkbox" name="published" defaultChecked={item?.published ?? true} className="size-5 accent-[var(--color-tunnel)]" />
        <span><span className="font-semibold">{t("publish")}</span> <span className="text-sm text-ink-soft">— {t("publishHint")}</span></span></label>
      {error && <Notice tone="bad">{t(`err_${error}`)}</Notice>}
      <div><Button type="submit" disabled={pending || uploading > 0} aria-busy={pending}>{item ? t("save") : t("create")}</Button></div>
    </form>
  );
}
