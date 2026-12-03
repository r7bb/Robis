/** The most a share card's headline holds before it is cut with an ellipsis. */
export const TITLE_MAX = 90;
/** The most its line underneath holds. */
export const DETAIL_MAX = 160;

/** Text for a card: one line of plain words, cut at a word with an ellipsis when too long. */
export function cardText(text: string, max: number): string {
  const plain = text.replace(/\s+/g, ' ').trim();
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max - 1);
  const atWord = cut.lastIndexOf(' ');
  return `${(atWord > max / 2 ? cut.slice(0, atWord) : cut).trimEnd()}…`;
}

/** "2 December 2026", as the card shows a date. */
export function cardDate(day: string): string {
  const date = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
