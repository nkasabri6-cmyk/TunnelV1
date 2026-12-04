"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";

/** Share the store's own link: the phone's share sheet when available, otherwise copy to the clipboard. */
export function ShareButton({ title }: { title: string }) {
  const t = useTranslations("app");
  const [copied, setCopied] = useState(false);
  return (
    <button type="button" data-share className="inline-flex h-9 items-center gap-1.5 rounded-full bg-paper px-3.5 text-sm font-semibold ring-1 ring-line hover:ring-ink"
      onClick={async () => {
        const url = location.href.split("#")[0];
        try {
          if (navigator.share) { await navigator.share({ title, url }); return; }
          await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2500);
        } catch { /* cancelled */ }
      }}>
      <svg aria-hidden viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4v11M7.5 8.5 12 4l4.5 4.5M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" /></svg>
      <span aria-live="polite">{copied ? t("linkCopied") : t("share")}</span>
    </button>
  );
}
