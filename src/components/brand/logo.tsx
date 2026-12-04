import { MARK_PATHS, MARK_VIEWBOX, WORDMARK_PATHS, WORDMARK_VIEWBOX } from "./logo-paths";

/** Official TUNNEL wordmark (vector from the brand book). Inherits color via currentColor. */
export function Wordmark({ className, title = "TUNNEL", tone = "light" }: { className?: string; title?: string; tone?: "light" | "dark" }) {
  return (
    <svg viewBox={WORDMARK_VIEWBOX} className={`tn-logo ${className ?? ""}`} data-tone={tone} role="img" aria-label={title} fill="currentColor">
      {WORDMARK_PATHS.map((d, i) => <path key={i} d={d} />)}
    </svg>
  );
}

/** Stacked TU/NN/EL mark for tight spaces (app icon, avatars, mobile header). */
export function Mark({ className, title = "TUNNEL" }: { className?: string; title?: string }) {
  return (
    <svg viewBox={MARK_VIEWBOX} className={className} role="img" aria-label={title} fill="currentColor">
      {MARK_PATHS.map((d, i) => <path key={i} d={d} />)}
    </svg>
  );
}
