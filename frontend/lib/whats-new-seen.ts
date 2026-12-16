/**
 * Which What's new entries arrived since this device last opened the page.
 * Only the newest title seen is kept, so nothing about the reader is stored.
 * A first visit marks nothing: everything would be new, which says nothing.
 */

const SEEN_KEY = 'robis.whats-new.seen';

/** The entries above the last one seen, newest first as the changelog runs. */
export function newSince(titles: readonly string[], lastSeen: string | null): ReadonlySet<string> {
  if (!lastSeen) return new Set();
  const at = titles.indexOf(lastSeen);
  // A title since reworded is not found: better to mark nothing than all.
  return new Set(at > 0 ? titles.slice(0, at) : []);
}

export function lastSeenEntry(): string | null {
  try {
    return localStorage.getItem(SEEN_KEY);
  } catch {
    return null;
  }
}

export function rememberSeenEntry(title: string): void {
  try {
    localStorage.setItem(SEEN_KEY, title);
  } catch {
    // Private mode: every visit is a first visit.
  }
}
