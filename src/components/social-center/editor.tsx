"use client";
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { browserClient } from "@/lib/supabase/browser";
import { mediaUrl } from "@/lib/media";
import { FORMATS, NETWORKS, textFor, type Network } from "@/lib/social";

type Init = { title: string; body: string; variants: Record<string, string>; networks: string[]; format: string; media: string[]; when: string; client: string; campaign: string };
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/**
 * Post editor: shared caption, optional text per network with live limits, images (uploaded to the workspace),
 * and a preview for each chosen network. Rendered inside a SocialForm, so every value is a form field.
 */
export function PostEditor({ org, init, clients }: { org: string; init: Init; clients: { id: string; name: string }[] }) {
  const t = useTranslations("sc");
  const [body, setBody] = useState(init.body);
  const [variants, setVariants] = useState<Record<string, string>>(init.variants);
  const [nets, setNets] = useState<string[]>(init.networks);
  const [media, setMedia] = useState<string[]>(init.media);
  const [busy, setBusy] = useState(0);
  const [upErr, setUpErr] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const toggle = (n: string) => setNets((xs) => (xs.includes(n) ? xs.filter((x) => x !== n) : [...xs, n]));
  async function upload(files: FileList | null) {
    setUpErr(false);
    for (const f of Array.from(files ?? [])) {
      if (media.length + busy >= 10 || !TYPES[f.type] || f.size > 8 * 1024 * 1024) { setUpErr(true); continue; }
      const path = `${org}/social/${crypto.randomUUID()}.${TYPES[f.type]}`;
      setBusy((n) => n + 1);
      const { error } = await browserClient().storage.from("portfolio").upload(path, f, { contentType: f.type });
      setBusy((n) => n - 1);
      if (error) setUpErr(true); else setMedia((m) => [...m, path]);
    }
    if (file.current) file.current.value = "";
  }
  const field = "h-11 w-full min-w-0 rounded-[var(--radius-field)] border border-line bg-sheet px-3";
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] [&>*]:min-w-0">
      <div className="grid content-start gap-4">
        <label className="grid gap-1.5 font-semibold">{t("postTitle")}<input name="title" required minLength={2} maxLength={120} defaultValue={init.title} className={`${field} font-normal`} /></label>
        <div className="grid gap-3 sm:grid-cols-3 [&>*]:min-w-0">
          <label className="grid gap-1.5 text-sm font-semibold">{t("client")}
            <select name="client" defaultValue={init.client} className={`${field} font-normal`}><option value="">{t("ownBrand")}</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className="grid gap-1.5 text-sm font-semibold">{t("format")}
            <select name="format" defaultValue={init.format} className={`${field} font-normal`}>{FORMATS.map((f) => <option key={f} value={f}>{t(`f_${f}`)}</option>)}</select></label>
          <label className="grid gap-1.5 text-sm font-semibold">{t("when")}<input type="datetime-local" name="when" defaultValue={init.when} className={`${field} font-normal`} /></label>
        </div>
        <fieldset>
          <legend className="font-semibold">{t("networks")}</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {NETWORKS.map((n) => (
              <label key={n.key} className="inline-flex cursor-pointer items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold ring-1 ring-line has-[:checked]:bg-ink has-[:checked]:text-paper has-[:checked]:ring-ink has-[:focus-visible]:outline has-[:focus-visible]:outline-2">
                <input type="checkbox" name="networks" value={n.key} checked={nets.includes(n.key)} onChange={() => toggle(n.key)} className="sr-only" />
                <span aria-hidden className="size-2.5 rounded-full" style={{ background: n.color }} />{t(`n_${n.key}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="grid gap-1.5 font-semibold">{t("caption")}
          <textarea name="body" value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} rows={6} className="min-h-36 rounded-[var(--radius-field)] border border-line bg-sheet p-3 font-normal" /></label>
        {NETWORKS.filter((n) => nets.includes(n.key)).map((n) => {
          const text = textFor(body, variants, n.key);
          const over = text.length > n.limit;
          return (
            <div key={n.key} className="grid gap-1">
              <details open={!!variants[n.key]}>
                <summary className="cursor-pointer text-sm font-semibold">{t("variant", { network: t(`n_${n.key}`) })}</summary>
                <textarea name={`v_${n.key}`} value={variants[n.key] ?? ""} onChange={(e) => setVariants((v) => ({ ...v, [n.key]: e.target.value }))} rows={3} maxLength={5000}
                  className="mt-2 w-full rounded-[var(--radius-field)] border border-line bg-sheet p-3" aria-label={t("variant", { network: t(`n_${n.key}`) })} />
              </details>
              <p className={`text-xs font-semibold ${over ? "text-bad" : "text-ink-soft"}`} data-counter={n.key}>{t(`n_${n.key}`)} · {over ? t("tooLongFor", { network: t(`n_${n.key}`) }) : t("chars", { n: text.length, limit: n.limit })}</p>
            </div>
          );
        })}
        <div className="grid gap-2">
          <p className="font-semibold">{t("media")}</p>
          {media.map((m) => <input key={m} type="hidden" name="media" value={m} />)}
          <ul className="flex flex-wrap gap-2">
            {media.map((m) => (
              <li key={m} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={mediaUrl(m)!} alt="" className="size-20 rounded-[12px] object-cover" />
                <button type="button" onClick={() => setMedia((xs) => xs.filter((x) => x !== m))} className="absolute -end-1 -top-1 rounded-full bg-ink px-1.5 text-xs text-paper" aria-label={t("remove")}>×</button>
              </li>
            ))}
            <li>
              <label className="grid size-20 cursor-pointer place-items-center rounded-[12px] border-2 border-dashed border-line text-center text-xs font-semibold text-tunnel hover:border-tunnel">
                {busy ? t("uploading") : t("addMedia")}
                <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={(e) => upload(e.target.files)} />
              </label>
            </li>
          </ul>
          {upErr && <p className="text-sm text-bad">{t("e_media")}</p>}
        </div>
        <label className="grid gap-1.5 text-sm font-semibold">{t("campaign")}<input name="campaign" maxLength={80} defaultValue={init.campaign} className={`${field} font-normal`} /></label>
      </div>
      <aside className="grid content-start gap-4" aria-label={t("preview")}>
        <p className="tn-label text-xs font-semibold text-ink-soft">{t("preview")}</p>
        {nets.length === 0 && <p className="text-sm text-ink-soft">{t("e_networks")}</p>}
        {NETWORKS.filter((n) => nets.includes(n.key)).map((n) => <Preview key={n.key} network={n.key} text={textFor(body, variants, n.key)} media={media} />)}
      </aside>
    </div>
  );
}

function Preview({ network, text, media }: { network: Network; text: string; media: string[] }) {
  const t = useTranslations("sc");
  const square = network === "instagram" || network === "facebook" || network === "linkedin";
  const tall = network === "tiktok" || network === "youtube";
  return (
    <article className="overflow-hidden rounded-[18px] bg-paper ring-1 ring-line" data-preview={network}>
      <header className="flex items-center gap-2 px-3 py-2 text-sm font-semibold"><span aria-hidden className="size-6 rounded-full bg-mist" />{t(`n_${network}`)}</header>
      {media[0] && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={mediaUrl(media[0])!} alt="" className={`w-full bg-mist object-cover ${tall ? "aspect-[9/12]" : square ? "aspect-square" : "aspect-video"}`} />
      )}
      <p className="whitespace-pre-line px-3 py-3 text-sm" dir="auto">{text.length > 300 ? `${text.slice(0, 300)}…` : text || "—"}</p>
    </article>
  );
}
