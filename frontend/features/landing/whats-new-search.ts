/**
 * Searching What's new: an entry matches when every word typed is in its
 * title or its brief, in any case, with a curly apostrophe and a straight
 * one the same. Nothing typed matches everything. No React, so tested alone.
 */

const fold = (text: string) => text.toLowerCase().replace(/[’‘]/g, "'");

export function matchesSearch(entry: { title: string; brief: string }, query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const text = fold(`${entry.title} ${entry.brief}`);
  return words.every((word) => text.includes(word));
}

/** An entry's anchor, from its title: "Mute a chat room" is `mute-a-chat-room`. */
export function entrySlug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[’‘']/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
