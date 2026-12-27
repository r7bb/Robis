/**
 * Suggesting what a search filter names while it is typed: after `from:@`,
 * `assignee:@`, `in:#` or `on:`, the people, rooms or boards it could mean.
 * Plain text work, so it is tested without a browser.
 */

/** What a filter names. */
export type FilterTarget = 'person' | 'room' | 'board';

/** A filter word being typed: what it names, where it starts, and its value so far. */
export type FilterWord = {
  name: 'from' | 'assignee' | 'in' | 'on';
  of: FilterTarget;
  start: number;
  query: string;
};

/** One thing a filter could name: `value` is what goes in the box. */
export type FilterChoice = { id: string; value: string; label: string; detail?: string };

/** Choices shown at once, at most. */
const SHOWN = 6;

const TARGET: Record<FilterWord['name'], FilterTarget> = {
  from: 'person',
  assignee: 'person',
  in: 'room',
  on: 'board',
};

/**
 * The filter word ending at the caret, if the caret is in one, at the
 * start or after a space: `from:@an`, `assignee:`, `in:#op`, `on:W`.
 */
export function activeFilterWord(text: string, caret: number): FilterWord | null {
  const before = text.slice(0, caret);
  const match = /(^|\s)(from:@?|assignee:@?|in:#?|on:)([a-z0-9._-]*)$/i.exec(before);
  if (!match) return null;
  const name = match[2]!.toLowerCase().replace(/[:@#]/g, '') as FilterWord['name'];
  const query = match[3]!;
  return { name, of: TARGET[name], start: caret - query.length - match[2]!.length, query };
}

/** The choices whose value, or any word of their label, starts with what was typed. */
export function matchingChoices(choices: readonly FilterChoice[], query: string): FilterChoice[] {
  const wanted = query.toLowerCase();
  return choices
    .filter(
      (choice) =>
        choice.value.toLowerCase().startsWith(wanted) ||
        choice.label
          .toLowerCase()
          .split(/\s+/)
          .some((word) => word.startsWith(wanted)),
    )
    .slice(0, SHOWN);
}

/** How a filter writes what it names: `from:@ana`, `in:#ops`, `on:WEB`. */
function filterText(name: FilterWord['name'], value: string): string {
  if (name === 'in') return `in:#${value}`;
  if (name === 'on') return `on:${value}`;
  return `${name}:${value === 'me' ? 'me' : `@${value}`}`;
}

/** The text with the filter word written out in full and a space after it, and where the caret goes. */
export function insertFilterValue(
  text: string,
  word: FilterWord,
  value: string,
): { text: string; caret: number } {
  const typed = /^(from:@?|assignee:@?|in:#?|on:)/i.exec(text.slice(word.start))?.[0] ?? '';
  const end = word.start + typed.length + word.query.length;
  const rest = text.slice(end);
  const spaced = /^\s/.test(rest);
  const inserted = `${filterText(word.name, value)}${spaced ? '' : ' '}`;
  return {
    text: text.slice(0, word.start) + inserted + rest,
    caret: word.start + inserted.length + (spaced ? 1 : 0),
  };
}
