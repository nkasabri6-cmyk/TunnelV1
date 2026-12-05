"use client";
import { useRef } from "react";
import { useTranslations } from "next-intl";

/** "Preview" for images and PDFs: opens the file in a dialog over the page (the file is fetched through its private link). */
export function FilePreview({ id, name, mime }: { id: string; name: string; mime: string }) {
  const t = useTranslations("files");
  const dlg = useRef<HTMLDialogElement>(null);
  const pdf = mime === "application/pdf";
  return (
    <>
      <button type="button" onClick={() => dlg.current?.showModal()} className="rounded-full px-3 py-1.5 text-sm font-semibold text-tunnel hover:bg-tunnel-tint" data-preview={id}>{t("preview")}</button>
      <dialog ref={dlg} aria-label={t("previewOf", { name })} onClick={(e) => { if (e.target === dlg.current) dlg.current?.close(); }}
        className="m-auto h-[min(88vh,900px)] w-[min(94vw,1000px)] overflow-hidden rounded-[20px] bg-paper p-0 shadow-2xl backdrop:bg-[#351E28]/70">
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2">
            <p className="min-w-0 truncate font-semibold" dir="auto">{name}</p>
            <button type="button" onClick={() => dlg.current?.close()} className="h-10 shrink-0 rounded-full px-4 font-semibold ring-1 ring-line hover:ring-ink">{t("close")}</button>
          </div>
          <div className="grid min-h-0 flex-1 place-items-center bg-mist">
            {pdf ? <iframe src={`/api/files/${id}`} title={name} className="h-full w-full border-0 bg-paper" loading="lazy" />
              // eslint-disable-next-line @next/next/no-img-element
              : <img src={`/api/files/${id}`} alt={name} loading="lazy" className="max-h-full max-w-full object-contain" />}
          </div>
        </div>
      </dialog>
    </>
  );
}
