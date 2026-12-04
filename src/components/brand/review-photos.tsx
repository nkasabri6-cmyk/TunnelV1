"use client";
import { useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { browserClient } from "@/lib/supabase/browser";
import { setReviewPhotos } from "@/lib/actions/brand-center";
import { mediaUrl } from "@/lib/media";

const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const MAX = 8 * 1024 * 1024;

/** The reviewer adds (or removes) up to 4 photos of the result on their review. */
export function ReviewPhotos({ reviewId, orgId, photos }: { reviewId: string; orgId: string; photos: string[] }) {
  const t = useTranslations("brandCenter");
  const router = useRouter();
  const [list, setList] = useState(photos);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const save = (next: string[]) => start(async () => {
    const r = await setReviewPhotos(reviewId, next);
    if (r?.error) { setError(r.error); return; }
    setList(next); setError(null); router.refresh();
  });
  async function add(files: FileList | null) {
    setError(null);
    const next = [...list];
    for (const f of Array.from(files ?? [])) {
      if (next.length >= 4) { setError("tooMany"); break; }
      const ext = TYPES[f.type];
      if (!ext) { setError("type"); continue; }
      if (f.size > MAX) { setError("size"); continue; }
      const path = `${orgId}/reviews/${crypto.randomUUID()}.${ext}`;
      const { error: e } = await browserClient().storage.from("portfolio").upload(path, f, { contentType: f.type, upsert: false });
      if (e) { setError("upload"); continue; }
      next.push(path);
    }
    if (input.current) input.current.value = "";
    if (next.length !== list.length) save(next);
  }
  return (
    <div className="grid gap-2" data-testid="review-photos">
      {list.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {list.map((p) => (
            <li key={p} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={mediaUrl(p)!} alt={t("photoAlt")} className="size-24 rounded-[12px] object-cover ring-1 ring-line" />
              <button type="button" disabled={busy} onClick={() => save(list.filter((x) => x !== p))}
                className="absolute -top-2 -end-2 grid size-7 place-items-center rounded-full bg-ink text-sm font-bold text-paper" aria-label={t("removePhoto")}>×</button>
            </li>
          ))}
        </ul>
      )}
      {list.length < 4 && (
        <label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold ring-1 ring-line hover:ring-ink">
          {busy ? t("saving") : t("addPhotos")}
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" disabled={busy} onChange={(e) => void add(e.target.files)} />
        </label>
      )}
      {error && <p role="status" className="text-sm font-semibold text-bad">{t(`e_${error}`)}</p>}
    </div>
  );
}
