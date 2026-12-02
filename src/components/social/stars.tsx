/** Read-only star rating (decorative glyphs + accessible label). */
export function Stars({ value, label, size = "text-xl" }: { value: number; label: string; size?: string }) {
  const full = Math.round(value);
  return (
    <span role="img" aria-label={label} className={`inline-flex gap-0.5 leading-none ${size}`} dir="ltr">
      {[1, 2, 3, 4, 5].map((n) => <span key={n} aria-hidden className={n <= full ? "text-tunnel" : "text-line"}>★</span>)}
    </span>
  );
}
