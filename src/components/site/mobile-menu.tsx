"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "@/i18n/navigation";

/**
 * Mobile navigation sheet. Opens from the top, traps nothing the user needs (Escape and the close button
 * always work), returns focus to the trigger, and respects the iPhone safe areas.
 */
export function MobileMenu({ label, closeLabel, children }: { label: string; closeLabel: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.querySelector<HTMLElement>("a, button, select")?.focus();
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; trigger.current?.focus(); };
  }, [open]);

  return (
    <>
      <button ref={trigger} type="button" aria-expanded={open} aria-controls="mobile-menu" onClick={() => setOpen(true)}
        className="grid size-11 place-items-center rounded-full text-ink hover:bg-ink/5 md:hidden">
        <span className="sr-only">{label}</span>
        <svg aria-hidden viewBox="0 0 24 24" className="size-6"><path d="M4 7h16M4 12h16M4 17h10" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
      </button>
      {open && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label={label}>
          <button type="button" aria-label={closeLabel} onClick={() => setOpen(false)} className="absolute inset-0 bg-ink/40 backdrop-blur-[2px] motion-safe:animate-[fade_.15s_ease-out]" />
          <div id="mobile-menu" ref={panel}
            className="absolute inset-x-0 top-0 max-h-[100dvh] overflow-y-auto rounded-b-[28px] bg-paper px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] shadow-[0_24px_60px_-30px_rgb(22_26_74/0.6)] motion-safe:animate-[drop_.2s_ease-out]">
            <div className="flex justify-end">
              <button type="button" onClick={() => setOpen(false)} className="grid size-11 place-items-center rounded-full hover:bg-ink/5">
                <span className="sr-only">{closeLabel}</span>
                <svg aria-hidden viewBox="0 0 24 24" className="size-6"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
              </button>
            </div>
            <nav className="grid gap-1 pb-2 text-xl font-bold" onClick={(e) => (e.target as HTMLElement).closest("a") && setOpen(false)}>{children}</nav>
          </div>
        </div>
      )}
    </>
  );
}
