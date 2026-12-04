import type { L10n } from "@/lib/site-content";

const LANGS = [["he", "עברית", "rtl"], ["ar", "العربية", "rtl"], ["en", "English", "ltr"]] as const;

/** One text field per language (Hebrew required). */
export function L10nFields({ name, label, value, area = false, max }: { name: string; label: string; value?: L10n; area?: boolean; max: number }) {
  const cls = "w-full rounded-[10px] border border-line bg-paper px-3";
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-semibold">{label}</legend>
      <div className="grid gap-2 md:grid-cols-3 [&>*]:min-w-0">
        {LANGS.map(([l, name2, dir]) => (
          <label key={l} className="grid gap-1 text-xs text-ink-soft">{name2}
            {area ? <textarea name={`${name}_${l}`} dir={dir} rows={3} maxLength={max} defaultValue={value?.[l] ?? ""} className={`${cls} py-2 text-[0.95rem] text-ink`} />
              : <input name={`${name}_${l}`} dir={dir} maxLength={max} defaultValue={value?.[l] ?? ""} className={`${cls} h-10 text-[0.95rem] text-ink`} />}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
