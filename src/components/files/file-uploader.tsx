"use client";
import { useId, useRef, useState, useEffect } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { browserClient } from "@/lib/supabase/browser";
import { finalizeUpload, prepareUpload, type FileTarget, type Purpose } from "@/lib/actions/files";
import { MAX_FILE_BYTES, resolveMime } from "@/lib/files/rules";
import { FileName } from "./file-name";

type Item = { key: string; name: string; state: "uploading" | "checking" | "done" | "error"; error?: string };

/**
 * Uploads straight from the browser to a single-use signed URL (no size limit from the app server),
 * then the server checks the real content and registers the file.
 */
export function FileUploader({ target, purposes, accept, onUploaded, onBusy, refresh = true, hideNote = false }: {
  target: FileTarget; purposes: Purpose[]; accept?: string; onUploaded?: (f: { id: string; name: string }) => void; onBusy?: (busy: boolean) => void; refresh?: boolean; hideNote?: boolean;
}) {
  const t = useTranslations("files");
  const router = useRouter();
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [purpose, setPurpose] = useState<Purpose>(purposes[0]);
  const [note, setNote] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [over, setOver] = useState(false);
  const busy = items.some((i) => i.state === "uploading" || i.state === "checking");
  useEffect(() => { onBusy?.(busy); }, [busy, onBusy]);

  const update = (key: string, patch: Partial<Item>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  async function send(files: FileList | File[]) {
    const batch = Array.from(files).slice(0, 10).map((f) => ({ f, key: `${f.name}-${f.size}-${Math.random()}` }));
    setItems((list) => [...batch.map(({ f, key }) => ({ key, name: f.name, state: "uploading" as const })), ...list].slice(0, 20));
    for (const { f, key } of batch) {
      try { await sendOne(f, key); } catch { update(key, { state: "error", error: t("err_generic") }); }
    }
    setNote("");
    if (input.current) input.current.value = "";
    if (refresh) router.refresh();
  }

  async function sendOne(f: File, key: string) {
    {
      if (!resolveMime(f.name, f.type)) { update(key, { state: "error", error: t("err_type") }); return; }
      if (f.size > MAX_FILE_BYTES) { update(key, { state: "error", error: t("err_size") }); return; }
      const prep = await prepareUpload({ ...target, name: f.name, type: f.type, size: f.size });
      if ("error" in prep) { update(key, { state: "error", error: t(`err_${prep.error}`) }); return; }
      const { error: upErr } = await browserClient().storage.from("files").uploadToSignedUrl(prep.path, prep.token, f, { contentType: prep.mime });
      if (upErr) { update(key, { state: "error", error: t("err_upload") }); return; }
      update(key, { state: "checking" });
      const fin = await finalizeUpload({ ...target, path: prep.path, name: f.name, mime: prep.mime, purpose, note: note || undefined });
      update(key, "error" in fin ? { state: "error", error: t(`err_${fin.error}`) } : { state: "done" });
      if (!("error" in fin)) onUploaded?.({ id: fin.id, name: f.name });
    }
  }

  return (
    <div className="grid gap-3">
      {purposes.length > 1 && (
        <fieldset className="flex flex-wrap gap-2">
          <legend className="sr-only">{t("purpose")}</legend>
          {purposes.map((p) => (
            <label key={p} className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors ${purpose === p ? "border-tunnel bg-tunnel text-paper" : "border-line hover:border-tunnel"}`}>
              <input type="radio" name={`${inputId}-purpose`} value={p} checked={purpose === p} onChange={() => setPurpose(p)} className="sr-only" />
              {t(`purpose_${p}`)}
            </label>
          ))}
        </fieldset>
      )}
      <label htmlFor={inputId}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (!busy && e.dataTransfer.files.length) void send(e.dataTransfer.files); }}
        className={`group relative grid cursor-pointer place-items-center gap-1 overflow-hidden rounded-[var(--radius-panel)] border-2 border-dashed px-5 py-7 text-center transition-colors focus-within:border-tunnel ${over ? "border-tunnel bg-tunnel-tint" : "border-line hover:border-tunnel"}`}>
        <svg aria-hidden viewBox="0 0 48 48" className="size-10 text-tunnel transition-transform group-hover:-translate-y-0.5">
          <path d="M8 34c3-14 13-24 32-26" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
          <path d="M24 22v16M17 29l7-7 7 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="font-bold">{busy ? t("working") : t("drop")}</span>
        <span className="text-sm text-ink-soft">{t("limits")}</span>
        <input ref={input} id={inputId} type="file" multiple disabled={busy} accept={accept} className="sr-only"
          onChange={(e) => e.target.files?.length && void send(e.target.files)} />
      </label>
      {!hideNote && <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder={t("notePlaceholder")} aria-label={t("note")}
        className="h-11 rounded-[var(--radius-field)] border border-line bg-sheet px-3 text-base focus:border-tunnel focus:outline-none" />}
      {items.length > 0 && (
        <ul className="grid gap-1.5 text-sm" aria-live="polite">
          {items.map((i) => (
            <li key={i.key} className="flex items-center justify-between gap-3 rounded-[10px] bg-sheet px-3 py-2">
              <FileName name={i.name} className="min-w-0 truncate" />
              <span className={`shrink-0 font-semibold ${i.state === "error" ? "text-bad" : i.state === "done" ? "text-ok" : "text-ink-soft"}`}>
                {i.state === "error" ? i.error : t(`state_${i.state}`)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
