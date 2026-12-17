/**
 * The Robis mark: an r reaching for a spark.
 *
 * A lowercase r in two strokes, a Grape stem and a Rose shoulder laid over
 * it, the shoulder reaching for a Saffron spark it has not quite touched.
 * Two strands meeting is the product (a copy on your device and a copy on
 * the server, converging); the gap before the spark is the work still on
 * its way. A ring was tried first and read as a loading spinner.
 *
 * Geometry only, in the brand's own colours rather than `currentColor`, so
 * the full palette appears together whatever theme a workspace picks.
 * Round strokes and a dot hold at 16px.
 */

/** The brand palette (docs/DESIGN.md). */
export const BRAND = {
  midnight: '#22162b',
  amethyst: '#451f55',
  /** Dusty Grape lifted a step (#724e91 is the swatch) so the stem holds on Midnight Violet. */
  grape: '#8d68b0',
  rose: '#e54f6d',
  saffron: '#f8c630',
} as const;

/** The mark on a 32 by 32 grid; app/icon.svg draws the same paths. */
const MARK = {
  stem: 'M9 23.5V9.5',
  shoulder: 'M9 17.5A8 8 0 0 1 17 9.5',
  spark: { cx: 22.5, cy: 9.5, r: 2.9 },
  stroke: 4.6,
} as const;

function LogoMark({ size = 28, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      // Decorative: every use sits beside the wordmark or a visually hidden
      // name, so announcing it again would read the brand twice.
      aria-hidden="true"
      focusable="false"
    >
      <path d={MARK.stem} stroke={BRAND.grape} strokeWidth={MARK.stroke} strokeLinecap="round" />
      <path d={MARK.shoulder} stroke={BRAND.rose} strokeWidth={MARK.stroke} strokeLinecap="round" />
      <circle {...MARK.spark} fill={BRAND.saffron} />
    </svg>
  );
}

/** Mark plus wordmark, for the nav and the footer. */
export function Logo({
  size = 32,
  className = '',
  markClassName = '',
  /** The wordmark scales with the mark rather than being set separately. */
  wordClassName = 'text-xl',
}: {
  size?: number;
  className?: string;
  markClassName?: string;
  wordClassName?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark size={size} className={markClassName} />
      <span className={`font-semibold tracking-tight ${wordClassName}`}>Robis</span>
    </span>
  );
}
