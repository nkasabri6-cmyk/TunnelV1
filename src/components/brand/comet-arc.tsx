/**
 * The signature graphic: the wordmark's comet arc, redrawn as a single stroke that
 * sweeps across the hero and lands its star on the search field. Decorative only.
 * The arc keeps the logo's direction (it's the brand) in RTL and LTR alike.
 */
export function CometArc({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 1200 260" className={className} aria-hidden="true" preserveAspectRatio="none">
      <path
        className="arc-path"
        pathLength={1}
        d="M 8 250 C 220 40, 760 -40, 1150 168"
        fill="none"
        stroke="currentColor"
        strokeWidth="26"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      <path
        className="arc-star"
        transform="translate(1156 176)"
        d="M0 -30 L8 -10 L29 -9 L13 4 L18 25 L0 13 L-18 25 L-13 4 L-29 -9 L-8 -10 Z"
        fill="currentColor"
      />
    </svg>
  );
}
