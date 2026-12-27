/**
 * A short memory of what each widget showed (and, kept shorter, what each
 * feedback page showed). A widget on a busy site is read on every visit to
 * that site, and each read would otherwise reach the API, which counts a
 * changelog's reads in one bucket with its own page. Kept a minute at
 * most, so taking the changelog down ends the widget within a minute; only
 * what was found is kept, so turning it on shows at once. The oldest entry
 * goes first once it is full.
 */
export function widgetCache<T>(ttlMs: number, max: number) {
  const entries = new Map<string, { at: number; value: T }>();
  return {
    get(key: string, now: number): T | null {
      const entry = entries.get(key);
      if (!entry) return null;
      if (now - entry.at >= ttlMs) {
        entries.delete(key);
        return null;
      }
      return entry.value;
    },
    set(key: string, value: T, now: number): void {
      entries.delete(key);
      entries.set(key, { at: now, value });
      while (entries.size > max) {
        const oldest = entries.keys().next().value;
        if (oldest === undefined) break;
        entries.delete(oldest);
      }
    },
  };
}
