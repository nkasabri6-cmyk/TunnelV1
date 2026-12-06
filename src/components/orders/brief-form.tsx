"use client";
import * as React from "react";
import { useLocale, useTranslations } from "next-intl";
import { FileUploader } from "@/components/files/file-uploader";

export type BriefField = {
  key: string; type: "text" | "textarea" | "select" | "multiselect" | "number" | "date" | "url";
  label: { he: string; ar?: string; en?: string }; required?: boolean;
  choices?: { value: string; label: { he: string; ar?: string; en?: string } }[];
};
export type BriefAnswers = Record<string, string | number | string[]>;

const pick = (l: { he: string; ar?: string; en?: string }, locale: string) => (l as Record<string, string>)[locale] || l.he;
const control = "w-full rounded-[var(--radius-field)] border border-line bg-sheet px-3.5 py-2.5 focus:border-tunnel focus:outline-none aria-[invalid=true]:border-bad";

/** Dynamic brief (section 9). Validation is repeated on the server by validate_brief(). */
export function BriefForm({ fields, value, onChange, errors = [] }: {
  fields: BriefField[]; value: BriefAnswers; onChange: (v: BriefAnswers) => void; errors?: string[];
}) {
  const locale = useLocale();
  const t = useTranslations("brief");
  const set = (k: string, v: string | number | string[] | undefined) => {
    const next = { ...value };
    if (v === undefined || v === "" || (Array.isArray(v) && v.length === 0)) delete next[k]; else next[k] = v;
    onChange(next);
  };
  return (
    <div className="grid gap-5">
      {fields.map((f) => {
        const id = `brief-${f.key}`;
        const bad = errors.includes(f.key);
        const label = (
          <span className="font-semibold">{pick(f.label, locale)}{!f.required && <span className="ms-2 text-sm font-normal text-ink-soft">{t("optional")}</span>}</span>
        );
        if (f.type === "select" || f.type === "multiselect") {
          const cur = value[f.key];
          const isOn = (v: string) => (f.type === "select" ? cur === v : Array.isArray(cur) && cur.includes(v));
          return (
            <fieldset key={f.key} className="grid gap-2" aria-invalid={bad}>
              <legend className="mb-1">{label}</legend>
              <div className="flex flex-wrap gap-2">
                {f.choices!.map((c) => (
                  <button key={c.value} type="button" aria-pressed={isOn(c.value)}
                    onClick={() => {
                      if (f.type === "select") set(f.key, isOn(c.value) && !f.required ? undefined : c.value);
                      else { const arr = Array.isArray(cur) ? cur : []; set(f.key, isOn(c.value) ? arr.filter((x) => x !== c.value) : [...arr, c.value]); }
                    }}
                    className={`inline-flex min-h-10 items-center rounded-[var(--radius-chip)] border px-4 transition-colors ${isOn(c.value) ? "border-ink bg-ink text-paper" : "border-line bg-paper hover:border-ink"}`}>
                    {pick(c.label, locale)}
                  </button>
                ))}
              </div>
              {bad && <p className="text-sm text-bad">{t("required")}</p>}
            </fieldset>
          );
        }
        return (
          <label key={f.key} htmlFor={id} className="grid gap-1.5">
            {label}
            {f.type === "textarea" ? (
              <textarea id={id} rows={3} className={control} aria-invalid={bad} maxLength={4000}
                value={(value[f.key] as string) ?? ""} onChange={(e) => set(f.key, e.target.value)} />
            ) : (
              <input id={id} className={control} aria-invalid={bad}
                type={f.type === "number" ? "number" : f.type === "date" ? "date" : f.type === "url" ? "url" : "text"}
                dir={f.type === "url" || f.type === "number" ? "ltr" : undefined} min={f.type === "number" ? 0 : undefined}
                value={(value[f.key] as string | number) ?? ""}
                onChange={(e) => set(f.key, f.type === "number" ? (e.target.value === "" ? undefined : Number(e.target.value)) : e.target.value)} />
            )}
            {bad && <span className="text-sm text-bad">{f.type === "url" ? t("badUrl") : t("required")}</span>}
          </label>
        );
      })}
    </div>
  );
}

/** Client-side mirror of validate_brief() for instant feedback. */
export function briefErrors(fields: BriefField[], v: BriefAnswers): string[] {
  return fields.filter((f) => {
    const a = v[f.key];
    const empty = a === undefined || a === "" || (Array.isArray(a) && a.length === 0);
    if (empty) return !!f.required;
    if (f.type === "url") return !/^https?:\/\/\S{3,}$/.test(String(a));
    if (f.type === "date") return !/^\d{4}-\d{2}-\d{2}$/.test(String(a));
    return false;
  }).map((f) => f.key);
}

/**
 * 9.7: a brief being filled is kept as a draft in this browser (per product or category) and restored on return;
 * cleared once the brief is sent. Browser storage can be missing or full — then it simply isn't kept.
 */
export function useBriefDraft(key: string): [BriefAnswers, (v: BriefAnswers) => void, boolean, () => void] {
  const storageKey = `tunnel-brief:${key}`;
  const [value, setValue] = React.useState<BriefAnswers>({});
  const [restored, setRestored] = React.useState(false);
  React.useEffect(() => {
    try { const raw = localStorage.getItem(storageKey); if (raw) { const v = JSON.parse(raw); if (v && typeof v === "object" && Object.keys(v).length) { setValue(v); setRestored(true); } } } catch { /* no storage */ }
  }, [storageKey]);
  const set = (v: BriefAnswers) => { setValue(v); try { if (Object.keys(v).length) localStorage.setItem(storageKey, JSON.stringify(v)); else localStorage.removeItem(storageKey); } catch { /* no storage */ } };
  const clear = () => { setValue({}); setRestored(false); try { localStorage.removeItem(storageKey); } catch { /* no storage */ } };
  return [value, set, restored, clear];
}

export function DraftNote({ onClear }: { onClear: () => void }) {
  const t = useTranslations("briefInfo");
  return <p role="status" className="flex flex-wrap items-center gap-2 rounded-[12px] bg-[#D7EFFF] px-3 py-2 text-sm text-[#351E28]" data-testid="brief-draft">{t("draftRestored")}<button type="button" onClick={onClear} className="font-semibold underline-offset-4 hover:underline">{t("draftClear")}</button></p>;
}

/**
 * 9.8: reference files attached while filling the brief. Until the order exists they are the person's private drafts;
 * the order line takes them over (see M69). Ids go in brief._files and names in brief._file_names (both hidden in
 * brief summaries).
 */
export function BriefFiles({ orgId, userId, value, onChange, onBusy }: { orgId: string; userId: string; value: BriefAnswers; onChange: (v: BriefAnswers) => void; onBusy?: (b: boolean) => void }) {
  const t = useTranslations("briefInfo");
  const ids = (Array.isArray(value._files) ? value._files : []) as string[];
  const names = (Array.isArray(value._file_names) ? value._file_names : []) as string[];
  const latest = React.useRef(value); latest.current = value;
  return (
    <div className="grid gap-2" data-testid="brief-files">
      <p className="font-semibold">{t("filesTitle")} <span className="ms-2 text-sm font-normal text-ink-soft">{t("filesHint")}</span></p>
      {ids.length > 0 && (
        <ul className="grid gap-1.5">
          {ids.map((id, i) => (
            <li key={id} className="flex items-center justify-between gap-3 rounded-[12px] bg-paper px-3 py-2 ring-1 ring-line">
              <span className="min-w-0 truncate font-semibold" dir="auto">{names[i] ?? id}</span>
              <button type="button" className="text-sm font-semibold text-bad" onClick={() => onChange({ ...value, _files: ids.filter((x) => x !== id), _file_names: names.filter((_, j) => j !== i) })}>{t("filesRemove")}</button>
            </li>
          ))}
        </ul>
      )}
      {ids.length < 10 && (
        <FileUploader target={{ orgId, entityType: "draft", entityId: userId }} purposes={["reference"]} refresh={false} hideNote onBusy={onBusy}
          onUploaded={(f) => { const cur = latest.current; const ci = (Array.isArray(cur._files) ? cur._files : []) as string[]; const cn = (Array.isArray(cur._file_names) ? cur._file_names : []) as string[];
            onChange({ ...cur, _files: [...ci, f.id].slice(0, 10), _file_names: [...cn, f.name.slice(0, 80)].slice(0, 10) }); }} />
      )}
    </div>
  );
}
