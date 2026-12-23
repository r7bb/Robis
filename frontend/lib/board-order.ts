import { type IssueStatus, positionBetween } from '@robis/shared';

/**
 * Where a dropped card goes (C1): a key between the cards it lands between,
 * so the move writes that card alone. Cards made offline have no key yet;
 * the nearest neighbours that have one bound the new key instead.
 */

type Card = { id: string; status: IssueStatus; position: string | null };

export function dropPosition(column: readonly Card[], movedId: string, index: number): string {
  return positionInGap(
    column.filter((card) => card.id !== movedId),
    index,
  );
}

/**
 * The key for a card put in gap `gap` of `column` (0 above the first, the
 * column's length below the last): a moved card, among the others, or a new
 * one added right there. One rule for both, so a card added in a gap sits
 * exactly where a card dropped in it would.
 */
export function positionInGap(column: readonly Card[], gap: number): string {
  const slot = Math.max(0, Math.min(gap, column.length));
  const above = column
    .slice(0, slot)
    .reverse()
    .find((card) => card.position !== null);
  const below = column.slice(slot).find((card) => card.position !== null);
  return positionBetween(above?.position ?? null, below?.position ?? null);
}
