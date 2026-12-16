import { fold } from './fold.ts';

/** What a label can be found by, and sorted on, on the Labels page. */
type Findable = { name: string; description?: string | null; issues: number };

/** How the Labels page lists them: by name, or the most used first. */
export type LabelOrder = 'name' | 'use';

/**
 * The labels whose name or description holds every word typed, in the
 * order asked: by name, or the most used first (ties by name). Everything
 * for nothing typed. Never changes the list it is given.
 */
export function findLabels<T extends Findable>(
  labels: readonly T[],
  query: string,
  order: LabelOrder = 'name',
): T[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const found = labels.filter((label) => {
    const haystack = fold(`${label.name} ${label.description ?? ''}`);
    return words.every((word) => haystack.includes(word));
  });
  const byName = (a: T, b: T) => a.name.localeCompare(b.name);
  return found.sort(order === 'use' ? (a, b) => b.issues - a.issues || byName(a, b) : byName);
}
