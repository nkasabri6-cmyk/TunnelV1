import type { ComponentProps, ReactNode } from "react";

const control =
  "w-full rounded-[var(--radius-field)] border border-line bg-sheet px-3.5 py-2.5 text-ink placeholder:text-ink-soft/70 transition-colors hover:border-ink-soft/50 focus:border-tunnel focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-0 aria-[invalid=true]:border-bad";

type Shared = { label: ReactNode; hint?: ReactNode; error?: string | null; name: string };

/** `name` doubles as the element id; pass `id` when the same field name appears more than once on a page. */
function Wrap({ label, hint, error, name, children }: Shared & { children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={name} className="text-[0.92rem] font-semibold">{label}</label>
      {children}
      {hint && !error && <p id={`${name}-hint`} className="text-sm text-ink-soft">{hint}</p>}
      {error && <p id={`${name}-error`} className="text-sm font-medium text-bad">{error}</p>}
    </div>
  );
}

const describedBy = (name: string, hint?: ReactNode, error?: string | null) =>
  error ? `${name}-error` : hint ? `${name}-hint` : undefined;

export function TextField({ label, hint, error, name, className = "", ...rest }: Shared & ComponentProps<"input">) {
  return (
    <Wrap label={label} hint={hint} error={error} name={rest.id ?? name}>
      <input id={rest.id ?? name} name={name} className={`${control} ${className}`} aria-invalid={!!error}
        aria-describedby={describedBy(rest.id ?? name, hint, error)} {...rest} />
    </Wrap>
  );
}

export function TextArea({ label, hint, error, name, ...rest }: Shared & ComponentProps<"textarea">) {
  return (
    <Wrap label={label} hint={hint} error={error} name={rest.id ?? name}>
      <textarea id={rest.id ?? name} name={name} className={`${control} min-h-28`} aria-invalid={!!error}
        aria-describedby={describedBy(rest.id ?? name, hint, error)} {...rest} />
    </Wrap>
  );
}

export function SelectField({ label, hint, error, name, children, ...rest }: Shared & ComponentProps<"select">) {
  return (
    <Wrap label={label} hint={hint} error={error} name={rest.id ?? name}>
      <select id={rest.id ?? name} name={name} className={control} aria-invalid={!!error}
        aria-describedby={describedBy(rest.id ?? name, hint, error)} {...rest}>{children}</select>
    </Wrap>
  );
}

/** Multi-select rendered as toggle chips (native checkboxes, fully keyboard accessible). */
export function ChipGroup({
  legend, hint, name, options, defaultValue = [], error,
}: { legend: ReactNode; hint?: ReactNode; name: string; options: { value: string; label: string }[]; defaultValue?: string[]; error?: string | null }) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1.5 text-[0.92rem] font-semibold">{legend}</legend>
      {hint && <p className="-mt-1 mb-1 text-sm text-ink-soft">{hint}</p>}
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.value} className="cursor-pointer">
            <input type="checkbox" name={name} value={o.value} defaultChecked={defaultValue.includes(o.value)} className="peer sr-only" />
            <span className="inline-flex h-9 items-center rounded-[var(--radius-chip)] border border-line bg-sheet px-3.5 text-sm transition-colors hover:border-tunnel/50 peer-checked:border-tunnel peer-checked:bg-tunnel peer-checked:text-paper peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-tunnel">
              {o.label}
            </span>
          </label>
        ))}
      </div>
      {error && <p className="text-sm font-medium text-bad">{error}</p>}
    </fieldset>
  );
}
