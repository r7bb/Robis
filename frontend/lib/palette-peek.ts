import type { Locale } from './i18n/locales.ts';
import { localTimeLine } from './local-time.ts';
import type { PersonFacts } from './person-title.ts';

/**
 * Quick look in the command palette: with an issue, a document or a person
 * highlighted, Right arrow opens a pane beside the list that shows it, and
 * Left arrow or Escape closes it again. No React here, so which rows can be
 * looked at, what the keys do and what the pane says are tested on their own
 * (command-palette.tsx and palette-peek-pane.tsx draw it).
 */

/** What a row in the palette can show in the pane. */
export type PeekTarget = { kind: 'issue' | 'document' | 'person'; id: string };

/** Narrower than this (Tailwind's `md`), there is no room beside the list: no pane. */
export const PEEK_MIN_WIDTH = 768;
/** The media query for a screen wide enough for the pane. */
export const PEEK_WIDE_QUERY = `(min-width: ${PEEK_MIN_WIDTH}px)`;
/** Wait this long after the highlight settles before reading what it is on. */
export const PEEK_SETTLE_MS = 120;
/** How many lines of a description or document the pane shows. */
export const PEEK_LINES = 4;
/** And at most this many letters of them, cut with an ellipsis. */
export const PEEK_CHARS = 320;

/** The row's quick look, if it has one. */
export function peekOf(command: { peek?: PeekTarget } | undefined): PeekTarget | null {
  return command?.peek ?? null;
}

type KeyLike = {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
};

type PeekState = {
  /** Whether the pane is showing now. */
  open: boolean;
  /** Whether the highlighted row has a quick look. */
  previewable: boolean;
  /** Whether the screen is wide enough for the pane beside the list. */
  wide: boolean;
  /** Whether the caret sits at the end of the field with nothing selected. */
  caretAtEnd: boolean;
};

export type PeekDecision = 'open' | 'close' | 'none';

/**
 * What a key does to the pane. Right arrow opens it on a row that has a
 * quick look, on a wide screen, once the caret is at the end of what was
 * typed (before that, it still moves the caret). Left arrow or Escape
 * closes it, before Escape would do anything else. A held modifier leaves
 * the arrows to the field: Shift selects and Alt moves by words.
 */
export function peekKeyDecision(event: KeyLike, state: PeekState): PeekDecision {
  if (event.key === 'Escape') return state.open ? 'close' : 'none';
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return 'none';
  if (event.key === 'ArrowLeft') return state.open ? 'close' : 'none';
  if (event.key !== 'ArrowRight' || state.open) return 'none';
  return state.wide && state.previewable && state.caretAtEnd ? 'open' : 'none';
}

/** Whether the field's caret is at the end with nothing selected. */
export function caretAtEnd(field: {
  value: string;
  selectionStart: number | null;
  selectionEnd: number | null;
}): boolean {
  const end = field.value.length;
  // A field that cannot say where its caret is (some input types) is taken as at the end.
  if (field.selectionStart === null || field.selectionEnd === null) return true;
  return field.selectionStart === end && field.selectionEnd === end;
}

/** Markdown's line openers: headings, list marks, checkboxes and quotes. */
const LINE_MARKS = /^(?:#{1,6}\s+|>\s?|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/;

/**
 * The first lines of a description or document as plain words: blank lines
 * and Markdown's line openers gone, at most `lines` of them and `chars`
 * letters in all, the last cut with an ellipsis. Empty for no text.
 */
export function firstLines(
  text: string | null | undefined,
  lines = PEEK_LINES,
  chars = PEEK_CHARS,
): string[] {
  if (!text) return [];
  const kept: string[] = [];
  let left = chars;
  for (const raw of text.split(/\r?\n/)) {
    if (kept.length >= lines || left <= 0) break;
    const line = raw.trim().replace(LINE_MARKS, '').trim();
    if (!line) continue;
    if (line.length > left) {
      kept.push(`${line.slice(0, Math.max(left - 1, 0)).trimEnd()}…`);
      break;
    }
    kept.push(line);
    left -= line.length;
  }
  return kept;
}

export type PersonPeek = {
  name: string;
  /** What they do here, with their pronouns when they gave them. */
  title: string | null;
  bio: string | null;
  /** Their local time, from the zone they chose to share. */
  localTime: string | null;
};

/** What the pane says about a person, from their profile here. */
export function personPeek(
  name: string,
  facts: PersonFacts,
  now: Date,
  locale: Locale = 'en',
): PersonPeek {
  const bio = facts.bio?.trim();
  const title = [facts.title?.trim(), facts.pronouns?.trim()].filter(Boolean).join(' · ');
  return {
    name,
    title: title || null,
    bio: bio || null,
    localTime: facts.zone ? localTimeLine(facts.zone, now, undefined, locale) : null,
  };
}
