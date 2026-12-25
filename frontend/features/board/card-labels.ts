/** How many labels a card names before it counts the rest. */
export const CARD_LABELS_NAMED = 3;

type CardLabel = { id: string; name: string; colour: string; description?: string | null };

/**
 * A card's labels as it shows them: the first few named, each beside its
 * colour, then how many more, with those named for the hint. A colour on
 * its own says nothing to someone who cannot tell it apart.
 */
export function cardLabels<L extends CardLabel>(
  labels: readonly L[],
): { named: L[]; more: { count: number; names: string } } {
  const named = labels.slice(0, CARD_LABELS_NAMED);
  const rest = labels.slice(CARD_LABELS_NAMED);
  return { named, more: { count: rest.length, names: rest.map((l) => l.name).join(', ') } };
}
