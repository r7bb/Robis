/**
 * Moving an issue's due day by dragging it to another day on the week.
 * No React here, so it is tested on its own.
 */

/** What a dragged due issue carries, so only it is taken by a day. */
export const DUE_TYPE = 'application/x-robis-due';

/** Whether a drag carries a due issue (not a file, words, or a board card). */
export function carriesDue(types: readonly string[] | DOMStringList | undefined): boolean {
  if (!types) return false;
  return Array.from(types as ArrayLike<string>).includes(DUE_TYPE);
}

/** The week's issues with one due on `dueOn` instead; the list given left as it was. */
export function moveDue<T extends { id: string; dueOn: string | null }>(
  issues: readonly T[],
  id: string,
  dueOn: string,
): T[] {
  return issues.map((issue) => (issue.id === id ? { ...issue, dueOn } : issue));
}
