import type { CSSProperties } from 'react';

/**
 * The style that places a `.segmented` choice's sliding pill (globals.css):
 * how many options, which is chosen, and optionally the pill's corner and
 * colour token (`--surface`, `--raised`).
 */
export function segmentedStyle(
  count: number,
  index: number,
  options: { radius?: string; pill?: 'surface' | 'raised' } = {},
): CSSProperties {
  return {
    '--count': count,
    '--index': Math.max(0, index),
    ...(options.radius ? { '--seg-radius': options.radius } : {}),
    ...(options.pill ? { '--seg-pill': `var(--${options.pill})` } : {}),
  } as CSSProperties;
}
