/**
 * A pointer or a finger drops a card into a gap between the cards drawn,
 * the card itself among them: gap 0 is above the first, gap n below the
 * nth. A move names a place among the other cards (`dropPosition`), as the
 * keyboard does. This turns the one into the other.
 *
 * `own` is the card's index in the column it is dropped in, or -1 when it
 * comes from another column. Null when the drop leaves it where it is:
 * the gap just above it or just below it.
 */
export function placeOfGap(own: number, gap: number): number | null {
  if (own === -1) return gap;
  if (gap === own || gap === own + 1) return null;
  return gap > own ? gap - 1 : gap;
}
