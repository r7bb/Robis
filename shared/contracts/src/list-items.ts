/**
 * The items of a list typed into an issue's description, for making them
 * sub-issues: lines that start with "-", "*", "+" or "•", a number ("1." or
 * "1)"), or a checkbox ("[ ]", "- [x]"), each with its marker taken off.
 * Everything else in the description is left alone.
 */

/** Sub-issues made from one list at most: a longer one is a plan, not a list. */
export const SUB_ISSUES_FROM_LIST_MAX = 25;
/** An issue title's longest, as the issues table keeps it. */
const TITLE_MAX = 200;

// Matched against a line already trimmed, ending in the item's first
// non-space character, so no text can make it backtrack.
const MARKER = /^(?:[-*+•]\s+(?:\[[ xX]\]\s+)?|\d{1,3}[.)]\s+|\[[ xX]\]\s+)(\S.*)$/;
/** Lines read at most: a description is short, and this keeps a huge one quick. */
const LINES_MAX = 2000;

/** The list's items in order, each once (ignoring case), trimmed to a title's length. */
export function listItems(text: string | null | undefined): string[] {
  if (!text) return [];
  const seen = new Set<string>();
  const items: string[] = [];
  for (const line of text.split(/\r?\n/, LINES_MAX)) {
    const item = MARKER.exec(line.trim())?.[1]?.slice(0, TITLE_MAX).trim();
    if (!item) continue;
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(item);
  }
  return items;
}

/** The items not already a sub-issue (by title, ignoring case), at most the cap. */
export function newListItems(
  text: string | null | undefined,
  existingTitles: readonly string[],
): string[] {
  const taken = new Set(existingTitles.map((title) => title.trim().toLowerCase()));
  return listItems(text)
    .filter((item) => !taken.has(item.toLowerCase()))
    .slice(0, SUB_ISSUES_FROM_LIST_MAX);
}
