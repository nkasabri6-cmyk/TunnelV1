"use client";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import type { StoreState } from "@/lib/actions/store";
import { saveImages, trackView } from "@/lib/actions/store";
import { browserClient } from "@/lib/supabase/browser";
import { Button } from "@/components/ui/button";
import { mediaUrl } from "@/lib/media";

type Action = (s: StoreState, f: FormData) => Promise<StoreState>;
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const MAX = 8 * 1024 * 1024;

/** A store form: keeps what was typed after an error, reports the result. */
export function StoreForm({ action, children, submit, ok, className = "grid gap-4", variant = "primary", size = "md", testId }: {
  action: Action; children?: React.ReactNode; submit: string; ok?: string; className?: string; variant?: "primary" | "quiet" | "danger" | "ghost"; size?: "sm" | "md"; testId?: string;
}) {
  const t = useTranslations("store");
  const [state, run, pending] = useActionState<StoreState, FormData>(action, null);
  const [, start] = useTransition();
  return (
    <form className={className} data-testid={testId} onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => { run(fd); }); }}>
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant={variant} size={size} disabled={pending} aria-busy={pending}>{submit}</Button>
        {state && <span role="status" className={`text-sm font-semibold ${state.error ? "text-bad" : "text-ok"}`}>{state.error ? (t.has(`e_${state.error}`) ? t(`e_${state.error}`) : t.has(state.error) ? t(state.error) : state.error) : ok ?? t("saved")}</span>}
      </div>
    </form>
  );
}

async function uploadOne(org: string, f: File): Promise<string | { error: string }> {
  const ext = TYPES[f.type];
  if (!ext) return { error: "type" };
  if (f.size > MAX) return { error: "size" };
  const path = `${org}/store/${crypto.randomUUID()}.${ext}`;
  const { error } = await browserClient().storage.from("portfolio").upload(path, f, { contentType: f.type, upsert: false });
  return error ? { error: "upload" } : path;
}

/** Logo or cover: upload replaces the image right away. */
export function ImagePicker({ org, field, current, label, shape = "wide" }: { org: string; field: "logo_path" | "cover_path"; current: string | null; label: string; shape?: "square" | "wide" }) {
  const t = useTranslations("store");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const url = mediaUrl(current);
  async function pick(files: FileList | null) {
    const f = files?.[0]; if (!f) return;
    setBusy(true); setError(null);
    const p = await uploadOne(org, f);
    if (typeof p !== "string") { setError(p.error); setBusy(false); return; }
    const r = await saveImages(org, field, p);
    setBusy(false);
    if (r?.error) setError(r.error); else router.refresh();
    if (input.current) input.current.value = "";
  }
  return (
    <div className="grid gap-2">
      <span className="font-semibold">{label}</span>
      <div className={`grid place-items-center overflow-hidden bg-cream ring-1 ring-line ${shape === "square" ? "size-28 rounded-[22px]" : "aspect-[3/1] w-full rounded-[20px]"}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url ? <img src={url} alt={label} className="size-full object-cover" /> : <span className="text-sm text-ink-soft">{t("imgHint")}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex h-10 cursor-pointer items-center rounded-full bg-ink px-4 text-sm font-semibold text-paper focus-within:ring-2 focus-within:ring-tunnel">
          {busy ? t("uploading") : url ? t("change") : t("upload")}
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label={`${label} — ${t("upload")}`} disabled={busy} onChange={(e) => pick(e.target.files)} />
        </label>
        {url && <button type="button" className="text-sm font-semibold text-bad underline" onClick={async () => { const r = await saveImages(org, field, null); if (!r?.error) router.refresh(); }}>{t("remove")}</button>}
        {error && <span role="alert" className="text-sm text-bad">{t(`e_${error}`)}</span>}
      </div>
    </div>
  );
}

/** Gallery: upload, reorder, remove — saved as one ordered list. */
export function GalleryEditor({ org, initial }: { org: string; initial: string[] }) {
  const t = useTranslations("store");
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  async function persist(next: string[]) {
    setItems(next);
    const r = await saveImages(org, "gallery", next);
    if (r?.error) setError(r.error); else router.refresh();
  }
  async function add(files: FileList | null) {
    setError(null); setBusy(true);
    const next = [...items];
    for (const f of Array.from(files ?? [])) {
      if (next.length >= 24) { setError("tooMany"); break; }
      const p = await uploadOne(org, f);
      if (typeof p === "string") next.push(p); else setError(p.error);
    }
    setBusy(false);
    if (input.current) input.current.value = "";
    if (next.length !== items.length) await persist(next);
  }
  const move = (i: number, d: -1 | 1) => { const n = [...items]; [n[i], n[i + d]] = [n[i + d], n[i]]; persist(n); };
  return (
    <div className="grid gap-3" data-testid="gallery-editor">
      {items.length === 0 ? <p className="text-ink-soft">{t("noGallery")}</p> : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {items.map((p, i) => (
            <li key={p} className="grid gap-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={mediaUrl(p)!} alt="" className="aspect-[4/3] w-full rounded-[14px] bg-cream object-cover ring-1 ring-line" />
              <span className="flex gap-1 text-xs">
                <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="rounded-full px-2 py-1 ring-1 ring-line disabled:opacity-40">{t("up")}</button>
                <button type="button" disabled={i === items.length - 1} onClick={() => move(i, 1)} className="rounded-full px-2 py-1 ring-1 ring-line disabled:opacity-40">{t("down")}</button>
                <button type="button" onClick={() => persist(items.filter((x) => x !== p))} className="ms-auto rounded-full px-2 py-1 font-semibold text-bad ring-1 ring-line">{t("remove")}</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <label className="inline-flex h-10 w-fit cursor-pointer items-center rounded-full bg-ink px-4 text-sm font-semibold text-paper focus-within:ring-2 focus-within:ring-tunnel">
        {busy ? t("uploading") : t("upload")}
        <input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label={`${t("gallery")} — ${t("upload")}`} disabled={busy} onChange={(e) => add(e.target.files)} />
      </label>
      {error && <p role="alert" className="text-sm text-bad">{t(`e_${error}`)}</p>}
    </div>
  );
}

/** Which sections the public page shows, in which order (sent as one hidden field). */
export function SectionsEditor({ initial, all }: { initial: string[]; all: string[] }) {
  const t = useTranslations("store");
  const [order, setOrder] = useState<string[]>([...initial, ...all.filter((s) => !initial.includes(s))]);
  const [on, setOn] = useState<Set<string>>(new Set(initial));
  const move = (i: number, d: -1 | 1) => setOrder((o) => { const n = [...o]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n; });
  return (
    <fieldset className="grid gap-2">
      <legend className="font-semibold">{t("sections")}</legend>
      <p className="text-sm text-ink-soft">{t("sectionsHint")}</p>
      <input type="hidden" name="sections" value={order.filter((s) => on.has(s)).join(",")} />
      <ol className="grid gap-1.5">
        {order.map((s, i) => (
          <li key={s} className="flex items-center gap-2 rounded-[12px] bg-sheet px-3 py-2 ring-1 ring-line">
            <input type="checkbox" id={`sec-${s}`} checked={on.has(s)} onChange={(e) => setOn((x) => { const n = new Set(x); if (e.target.checked) n.add(s); else n.delete(s); return n; })} className="size-5 accent-[var(--color-tunnel)]" />
            <label htmlFor={`sec-${s}`} className="flex-1 font-medium">{t(`sec_${s}`)}</label>
            <button type="button" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`${t(`sec_${s}`)} — ${t("up")}`} className="rounded-full px-2 py-0.5 text-sm ring-1 ring-line disabled:opacity-40">↑</button>
            <button type="button" disabled={i === order.length - 1} onClick={() => move(i, 1)} aria-label={`${t(`sec_${s}`)} — ${t("down")}`} className="rounded-full px-2 py-0.5 text-sm ring-1 ring-line disabled:opacity-40">↓</button>
          </li>
        ))}
      </ol>
    </fieldset>
  );
}

/** Products: display order and featured flags, saved together. */
export function ProductOrder({ products, featured }: { products: { id: string; title: string; cover: string | null; status: string }[]; featured: string[] }) {
  const t = useTranslations("store");
  const [order, setOrder] = useState(products.map((p) => p.id));
  const [feat, setFeat] = useState<string[]>(featured);
  const by = new Map(products.map((p) => [p.id, p]));
  const move = (i: number, d: -1 | 1) => setOrder((o) => { const n = [...o]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n; });
  return (
    <>
      <input type="hidden" name="order" value={order.join(",")} />
      <input type="hidden" name="featured" value={feat.join(",")} />
      <ol className="grid gap-2" data-testid="product-order">
        {order.map((id, i) => {
          const p = by.get(id)!; const isF = feat.includes(id);
          return (
            <li key={id} className="grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-3 rounded-[14px] bg-sheet p-2 pe-3 ring-1 ring-line">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {p.cover ? <img src={mediaUrl(p.cover)!} alt="" className="size-12 rounded-[10px] bg-cream object-cover" /> : <span className="size-12 rounded-[10px] bg-cream" />}
              <span className="min-w-0"><span className="block truncate font-semibold">{p.title}</span>{isF && <span className="text-xs font-semibold text-tunnel">★ {t("featured")}</span>}</span>
              <span className="flex flex-wrap justify-end gap-1">
                <button type="button" onClick={() => setFeat((f) => isF ? f.filter((x) => x !== id) : f.length < 12 ? [...f, id] : f)} aria-pressed={isF}
                  className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ${isF ? "bg-tunnel text-paper ring-tunnel" : "ring-line"}`}>{isF ? t("unfeature") : t("feature")}</button>
                <button type="button" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`${p.title} — ${t("up")}`} className="rounded-full px-2 py-1 text-xs ring-1 ring-line disabled:opacity-40">↑</button>
                <button type="button" disabled={i === order.length - 1} onClick={() => move(i, 1)} aria-label={`${p.title} — ${t("down")}`} className="rounded-full px-2 py-1 text-xs ring-1 ring-line disabled:opacity-40">↓</button>
              </span>
            </li>
          );
        })}
      </ol>
    </>
  );
}

/** Bundle lines: product + quantity rows. */
export function PackageItems({ products, initial }: { products: { id: string; title: string }[]; initial: { offering_id: string; qty: number }[] }) {
  const t = useTranslations("store");
  const [rows, setRows] = useState(initial.length ? initial : [{ offering_id: "", qty: 1 }, { offering_id: "", qty: 1 }]);
  return (
    <fieldset className="grid gap-2">
      <legend className="font-semibold">{t("pkgItems")}</legend>
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,1fr)_6rem_auto] items-end gap-2">
          <label className="grid gap-1 text-sm">{t("pkgItem")} {i + 1}
            <select name="item" value={r.offering_id} onChange={(e) => setRows((x) => x.map((y, j) => j === i ? { ...y, offering_id: e.target.value } : y))}
              className="h-11 rounded-[var(--radius-field)] border border-line bg-sheet px-3 text-base">
              <option value="">{t("choose")}</option>{products.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select></label>
          <label className="grid gap-1 text-sm">{t("qty")}
            <input name="qty" type="number" min={1} max={100000} value={r.qty} onChange={(e) => setRows((x) => x.map((y, j) => j === i ? { ...y, qty: Number(e.target.value) } : y))}
              className="h-11 rounded-[var(--radius-field)] border border-line bg-sheet px-3 text-base" /></label>
          <button type="button" disabled={rows.length <= 2} onClick={() => setRows((x) => x.filter((_, j) => j !== i))} className="h-11 rounded-full px-3 text-sm text-bad ring-1 ring-line disabled:opacity-40">{t("remove")}</button>
        </div>
      ))}
      {rows.length < 8 && <button type="button" onClick={() => setRows((x) => [...x, { offering_id: "", qty: 1 }])} className="w-fit text-sm font-semibold text-tunnel underline">+ {t("pkgItem")}</button>}
    </fieldset>
  );
}

/** Counts one store view after the page shows (never for bots that don't run scripts). */
export function ViewCounter({ org, offering }: { org: string; offering?: string }) {
  const sent = useRef(false);
  useEffect(() => { if (!sent.current) { sent.current = true; trackView(org, offering); } }, [org, offering]);
  return null;
}
