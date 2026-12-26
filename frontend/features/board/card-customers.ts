/** What a card's customers chip says: the short words shown, and the sentence read aloud. */
type CustomerChip = { text: string; sentence: string };

/** How many customers asked for an issue, in words for its card; nothing with none. */
export function customerChip(count: number): CustomerChip | null {
  if (!Number.isInteger(count) || count <= 0) return null;
  const noun = count === 1 ? 'customer' : 'customers';
  return {
    text: `${count} ${noun}`,
    sentence: `Asked for by ${count} ${noun}`,
  };
}
