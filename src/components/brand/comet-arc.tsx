/**
 * The signature graphic: the wordmark's comet arc, redrawn as a single stroke that sweeps across the hero
 * and lands its star at the search field. Decorative only. Uniform scaling (no distortion of the star),
 * and the drawing stays inside its viewBox so it is never cut at any width.
 * The arc keeps the logo's direction (it's the brand) in RTL and LTR alike.
 */
export function CometArc({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 1200 220" className={className} aria-hidden="true" preserveAspectRatio="xMidYMax meet">
      <path className="arc-path" pathLength={1} d="M 24 206 C 260 30, 760 -10, 1120 150"
        fill="none" stroke="currentColor" strokeWidth="22" strokeLinecap="round" />
      {/* position on the group: the entrance animation transforms only the star itself */}
      <g transform="translate(1146 158) scale(0.9)">
        <path className="arc-star" d="M0 -30 L8 -10 L29 -9 L13 4 L18 25 L0 13 L-18 25 L-13 4 L-29 -9 L-8 -10 Z" fill="currentColor" />
      </g>
    </svg>
  );
}
