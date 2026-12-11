/**
 * The cards picked on a board as text to paste: one line each, its key and
 * its title, so a list for a stand-up or a chat message is one copy away.
 * In chat each key opens its issue again. A card made offline has no key
 * yet and is its title alone.
 */
export function selectedAsLines(
  cards: readonly { key: string | null | undefined; title: string }[],
): string {
  return cards
    .map(({ key, title }) => {
      const words = title.replace(/\s+/g, ' ').trim();
      return key ? `${key} ${words}` : words;
    })
    .join('\n');
}
