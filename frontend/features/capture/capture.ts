/**
 * Quick capture: a new issue from wherever one is, without leaving the page.
 * The rules here are kept apart from the sheet so they can be tested alone.
 */

import type { IssuePriority } from '@robis/shared';

type Board = { id: string; archived: boolean };

/** The longest title the API takes. */
export const CAPTURE_TITLE_MAX = 200;

/** What asks for the sheet: the palette, the top bar's New button, or the C key. */
const ASKED = 'robis:capture';

/**
 * Words the sheet starts with, from somewhere an issue is being made out of
 * (a thread in a space): a title to edit, and a description filed with it.
 */
export type CaptureStart = { title: string; description: string; from: string };

type Asked = { projectId: string | null; start: CaptureStart | null };

/** Ask for the sheet, starting on `projectId` when given, and with `start`'s words when given. */
export function openCapture(projectId: string | null = null, start: CaptureStart | null = null) {
  window.dispatchEvent(new CustomEvent<Asked>(ASKED, { detail: { projectId, start } }));
}

/** Hear the sheet being asked for; returns how to stop. */
export function onCaptureAsked(handler: (asked: Asked) => void): () => void {
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<Partial<Asked>>).detail;
    handler({ projectId: detail?.projectId ?? null, start: detail?.start ?? null });
  };
  window.addEventListener(ASKED, listener);
  return () => window.removeEventListener(ASKED, listener);
}

/** The longest description the API takes. */
const DESCRIPTION_MAX = 20_000;

/**
 * An issue made from a thread in a space: its title, cut to fit, and a
 * description that says where it came from, with a link back.
 */
export function threadIssueStart(threadTitle: string, threadUrl: string): CaptureStart {
  const title = threadTitle.replace(/\s+/g, ' ').trim();
  return {
    title: captureTitle(title),
    description: `From the thread “${title}” in Spaces:\n${threadUrl}`.slice(0, DESCRIPTION_MAX),
    from: 'the thread',
  };
}

/**
 * Which board the sheet starts on: the one asked for, else the last one
 * used here, else the first, always an open board; none if there is none.
 */
export function startingBoard(
  boards: readonly Board[],
  asked: string | null,
  remembered: string | null,
): string | null {
  const open = boards.filter((board) => !board.archived);
  const isOpen = (id: string | null) => id !== null && open.some((board) => board.id === id);
  if (isOpen(asked)) return asked;
  if (isOpen(remembered)) return remembered;
  return open[0]?.id ?? null;
}

type KeyLike = {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  repeat: boolean;
};

/** C alone, not held down: with a modifier it is someone else's shortcut (copy, for one). */
export function isCaptureKey(event: KeyLike): boolean {
  if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) {
    return false;
  }
  return event.key.toLowerCase() === 'c';
}

/** A title fit to file: trimmed, and cut to what the API takes; empty means nothing to file. */
export function captureTitle(typed: string): string {
  return typed.trim().slice(0, CAPTURE_TITLE_MAX);
}

/** The words that set a priority, each after a `!`, as typed in a title. */
const PRIORITY_WORDS: Record<string, IssuePriority> = {
  urgent: 'URGENT',
  high: 'HIGH',
  medium: 'MEDIUM',
  med: 'MEDIUM',
  low: 'LOW',
};

/** `!high` as a word of its own: not inside another word, not part of `hi!high`. */
const PRIORITY_TOKEN = /(^|\s)!(urgent|high|medium|med|low)(?=\s|$)/gi;

/**
 * What was typed in the sheet, read: the title, and a priority given as
 * `!urgent`, `!high`, `!medium` (or `!med`) or `!low` anywhere in it, taken
 * out of the title. The last one typed wins. Without one, null: the board's
 * default.
 */
export function readCapture(typed: string): { title: string; priority: IssuePriority | null } {
  let priority: IssuePriority | null = null;
  const rest = typed.replace(PRIORITY_TOKEN, (_match, before: string, word: string) => {
    priority = PRIORITY_WORDS[word.toLowerCase()] ?? priority;
    return before;
  });
  return { title: captureTitle(rest.replace(/\s+/g, ' ')), priority };
}
