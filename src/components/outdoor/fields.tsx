/** Small form fields for the Outdoor company screens (server-renderable). */
export function F({ label, name, type = "text", required, defaultValue, min, max, step, children, hint, wide }: {
  label: string; name: string; type?: string; required?: boolean; defaultValue?: string | number; min?: number | string; max?: number | string; step?: string;
  children?: React.ReactNode; hint?: string; wide?: boolean;
}) {
  const id = `f-${name}`;
  const cls = "h-11 w-full rounded-[12px] border border-line bg-paper px-3 text-[0.95rem] focus:border-ink focus:outline-none";
  return (
    <div className={`grid gap-1 ${wide ? "sm:col-span-2" : ""}`}>
      <label htmlFor={id} className="text-sm font-semibold">{label}</label>
      {children ? <select id={id} name={name} required={required} defaultValue={defaultValue} className={cls}>{children}</select>
        : type === "textarea" ? <textarea id={id} name={name} required={required} defaultValue={defaultValue} rows={3} className={`${cls} h-auto py-2`} />
          : <input id={id} name={name} type={type} required={required} defaultValue={defaultValue} min={min} max={max} step={step} className={cls} dir={type === "email" || type === "tel" || type === "url" ? "ltr" : undefined} />}
      {hint && <p className="text-xs text-ink-soft">{hint}</p>}
    </div>
  );
}
