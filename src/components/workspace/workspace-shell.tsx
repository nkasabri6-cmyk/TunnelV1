"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "@/i18n/navigation";

/**
 * Workspace frame. Desktop (lg+): fixed side navigation. Phone/tablet: a compact top bar with the business name
 * and a menu button; the same navigation opens as a drawer from the start side (RTL and LTR aware), so the page
 * content is the first thing on screen.
 */
export function WorkspaceShell({ brand, title, subtitle, menuLabel, closeLabel, nav, children, tone = "light" }: {
  brand: ReactNode; title: string; subtitle: string; menuLabel: string; closeLabel: string; nav: ReactNode; children: ReactNode; tone?: "light" | "ink";
}) {
  const ink = tone === "ink";
  const bar = ink ? "bg-ink text-paper" : "bg-paper text-ink border-b border-line";
  const side = ink ? "bg-ink text-paper" : "bg-paper text-ink lg:border-e lg:border-line";
  const hover = ink ? "hover:bg-paper/10" : "hover:bg-canvas";
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; trigger.current?.focus(); };
  }, [open]);

  return (
    <div className="min-h-dvh bg-canvas lg:grid lg:grid-cols-[264px_1fr] print:block">
      {/* phone / tablet top bar */}
      <div className={`sticky top-0 z-30 flex items-center gap-3 ${bar} px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] lg:hidden print:hidden`}>
        <button ref={trigger} type="button" aria-expanded={open} aria-controls="ws-nav" onClick={() => setOpen(true)}
          className={`grid size-11 shrink-0 place-items-center rounded-full ${hover}`}>
          <span className="sr-only">{menuLabel}</span>
          <svg aria-hidden viewBox="0 0 24 24" className="size-6"><path d="M4 7h16M4 12h16M4 17h10" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
        </button>
        <span className="grid min-w-0 flex-1 leading-tight">
          <span className="truncate font-extrabold">{title}</span>
          <span className={`truncate text-xs ${ink ? "text-paper/70" : "text-ink-soft"}`}>{subtitle}</span>
        </span>
        <span className="shrink-0 [&_svg]:h-6 [&_svg]:w-auto">{brand}</span>
      </div>

      {open && <button type="button" aria-label={closeLabel} onClick={() => setOpen(false)} className="fixed inset-0 z-40 bg-ink/45 lg:hidden motion-safe:animate-[fade_.15s_ease-out]" />}
      <aside id="ws-nav" aria-label={title}
        className={`fixed inset-y-0 start-0 z-50 w-[86vw] max-w-[320px] ${side} transition-[transform,visibility] duration-200 ease-out motion-reduce:transition-none
          lg:static lg:z-auto lg:w-auto lg:max-w-none lg:translate-x-0 lg:shadow-none print:hidden
          ${open ? "visible translate-x-0 shadow-2xl" : "invisible -translate-x-full rtl:translate-x-full lg:visible lg:rtl:translate-x-0"}`}>
        <div className="flex h-full flex-col gap-6 overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))] lg:sticky lg:top-0 lg:h-dvh">
          <div className="flex items-center justify-between lg:hidden">
            <span className="[&_svg]:h-7 [&_svg]:w-auto">{brand}</span>
            <button type="button" onClick={() => setOpen(false)} className={`grid size-11 place-items-center rounded-full ${hover}`}>
              <span className="sr-only">{closeLabel}</span>
              <svg aria-hidden viewBox="0 0 24 24" className="size-6"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
            </button>
          </div>
          {nav}
        </div>
      </aside>
      <main id="main" className="min-w-0 px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-6 sm:px-10 sm:py-10 print:bg-paper print:p-0">{children}</main>
    </div>
  );
}
