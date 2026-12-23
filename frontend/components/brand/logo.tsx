import { MARK_TILES } from './mark.ts';
import { wordmarkFont } from './wordmark-font.ts';

/**
 * The Robis mark: an R built from four tiles of the colour family
 * (`mark.ts` holds the geometry and says why).
 *
 * Geometry only, and deliberately so: four tiles on a grid hold at 16px
 * and do not pretend to be more than they are. Without a `size` it takes
 * its size from `className`.
 */
function LogoMark({ size, className = '' }: { size?: number; className?: string }) {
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
      {MARK_TILES.map((tile) => (
        <path key={tile.name} d={tile.d} fill={tile.fill} />
      ))}
    </svg>
  );
}

/**
 * Mark plus wordmark, for the nav and the footer.
 *
 * Everything is measured in `em` from the font size `wordClassName` sets,
 * so a lockup at any size is an exact scale of any other. The landing's
 * giant name relies on that to shrink into the header's logo seamlessly.
 */
export function Logo({
  className = '',
  wordClassName = 'text-lg',
  dock = false,
}: {
  className?: string;
  /** The font size, which sizes everything else. */
  wordClassName?: string;
  /** Marks the header's logo as the place the landing's name docks into. */
  dock?: boolean;
}) {
  return (
    <span
      data-dock={dock ? '' : undefined}
      className={`inline-flex items-center gap-[0.45em] leading-none ${wordClassName} ${className}`}
    >
      <LogoMark className="h-[1.5em] w-[1.5em] shrink-0" />
      <span className={`${wordmarkFont.className} font-bold tracking-[-0.035em]`}>Robis</span>
    </span>
  );
}
