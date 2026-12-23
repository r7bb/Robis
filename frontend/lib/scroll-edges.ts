/**
 * Which edges of a strip that scrolls sideways (chat room tabs, a board's
 * columns) have more beyond them, and the fade that says so. A pixel or two
 * of rounding at either end is not more.
 */

export interface ScrollEdges {
  readonly left: boolean;
  readonly right: boolean;
}

const ROUNDING = 2;
const FADE = '1.5rem';

export function edgesOf(box: {
  scrollLeft: number;
  clientWidth: number;
  scrollWidth: number;
}): ScrollEdges {
  return {
    left: box.scrollLeft > ROUNDING,
    right: box.scrollLeft + box.clientWidth < box.scrollWidth - ROUNDING,
  };
}

/** A mask fading each edge with more beyond it, or 'none'. */
export function edgeFade(edges: ScrollEdges): string {
  if (!edges.left && !edges.right) return 'none';
  const from = edges.left ? `transparent, black ${FADE}` : 'black';
  const to = edges.right ? `black calc(100% - ${FADE}), transparent` : 'black';
  return `linear-gradient(to right, ${from}, ${to})`;
}
