"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { suggest, type Suggestion } from "@/lib/actions/suggest";

const KEY = "tunnel-recent-searches";
function readRecent(): string[] { try { const v = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 5) : []; } catch { return []; } }
function saveRecent(list: string[]) { try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 5))); } catch { /* storage unavailable */ } }

type Row = { key: string; label: string; sub?: string; href?: string; q?: string; group: "recent" | "popular" | "match" };

/** The search field with suggestions: recent searches (this browser only), categories with the most products, and live matches. */
export function SearchSuggest({ action, placeholder, defaultValue, className }: { action: string; placeholder: string; defaultValue?: string; className: string }) {
  const t = useTranslations("suggest");
  const id = useId(); const list = `${id}-list`;
  const [q, setQ] = useState(defaultValue ?? "");
  const [open, setOpen] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const [res, setRes] = useState<{ items: Suggestion[]; popular: boolean } | null>(null);
  const [active, setActive] = useState(-1);
  const seq = useRef(0); const input = useRef<HTMLInputElement>(null);
  useEffect(() => { setRecent(readRecent()); }, []);
  useEffect(() => {
    if (!open) return;
    const n = ++seq.current;
    const h = setTimeout(async () => { const r = await suggest(q.trim().length >= 2 ? q : ""); if (n === seq.current) { setRes(r); setActive(-1); } }, q.trim().length >= 2 ? 180 : 0);
    return () => clearTimeout(h);
  }, [q, open]);

  const typing = q.trim().length >= 2;
  const rows: Row[] = [
    ...(!typing ? recent.map((r) => ({ key: `r-${r}`, label: r, q: r, group: "recent" as const })) : []),
    ...((res?.items ?? []).filter(() => res!.popular === !typing).map((s, i) => ({ key: `s-${i}-${s.href}`, label: s.label, sub: s.kind === "category" ? t("products", { n: s.count ?? 0 }) : s.kind === "business" ? t("business") : s.sub, href: s.href, group: (typing ? "match" : "popular") as Row["group"] }))),
  ];
  function remember(v: string) { const s = v.trim(); if (s.length < 2) return; const next = [s, ...readRecent().filter((x) => x !== s)].slice(0, 5); saveRecent(next); setRecent(next); }
  function go(r: Row) { if (r.href) { remember(q); window.location.assign(r.href); } else if (r.q) { setQ(r.q); remember(r.q); input.current?.form?.requestSubmit(); } }
  const groupLabel = (g: Row["group"]) => (g === "recent" ? t("recent") : g === "popular" ? t("popular") : t("matches"));

  return (
    <div className="relative min-w-0 flex-1" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false); }}>
      <input ref={input} id="q" name="q" type="search" required minLength={2} value={q} placeholder={placeholder} enterKeyHint="search" autoComplete="off"
        role="combobox" aria-expanded={open && rows.length > 0} aria-controls={list} aria-autocomplete="list" aria-activedescendant={active >= 0 ? `${id}-o${active}` : undefined}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(rows.length - 1, a + 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(-1, a - 1)); }
          else if (e.key === "Escape") setOpen(false);
          else if (e.key === "Enter") { if (active >= 0 && rows[active]) { e.preventDefault(); go(rows[active]); } else remember(q); }
        }}
        className={className} data-testid="search-input" />
      {open && rows.length > 0 && (
        <ul id={list} role="listbox" aria-label={t("label")} className="absolute inset-x-0 top-[calc(100%+12px)] z-30 max-h-[60vh] overflow-y-auto rounded-[20px] bg-paper p-2 text-start shadow-[0_18px_48px_-16px_rgb(53_30_40/0.45)] ring-1 ring-line" data-testid="suggestions">
          {rows.map((r, i) => (
            <li key={r.key} role="presentation">
              {(i === 0 || rows[i - 1].group !== r.group) && <p className="px-3 pb-1 pt-2 text-xs font-bold text-ink-soft" role="presentation">{groupLabel(r.group)}</p>}
              <div id={`${id}-o${i}`} role="option" aria-selected={i === active} tabIndex={-1} data-group={r.group}
                onMouseDown={(e) => e.preventDefault()} onClick={() => go(r)}
                className={`flex cursor-pointer items-center justify-between gap-3 rounded-[12px] px-3 py-2.5 ${i === active ? "bg-[#D7EFFF] text-[#351E28]" : "hover:bg-mist"}`}>
                <span className="min-w-0 truncate font-semibold">{r.label}</span>
                {r.sub && <span className="shrink-0 text-sm text-ink-soft">{r.sub}</span>}
              </div>
            </li>
          ))}
          {!typing && recent.length > 0 && (
            <li role="presentation" className="px-3 pt-1"><button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { saveRecent([]); setRecent([]); }} className="text-sm font-semibold text-tunnel underline-offset-4 hover:underline">{t("clearRecent")}</button></li>
          )}
        </ul>
      )}
    </div>
  );
}
