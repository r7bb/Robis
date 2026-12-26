import type { Locale } from '../../lib/i18n/locales.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';

/**
 * The triage inbox's keys and words, kept apart from the page so they can be
 * tested without a browser. Words come in the language asked for.
 */

/** What a key does in the inbox. Letters the board leaves free. */
export type TriageAction = 'next' | 'previous' | 'accept' | 'decline' | 'duplicate' | 'snooze';

/**
 * Letters only: the arrows stay the page's for scrolling, and move through
 * the list only while focus is on it (see `listArrow`).
 */
const TRIAGE_KEYS: Readonly<Record<string, TriageAction>> = {
  j: 'next',
  k: 'previous',
  a: 'accept',
  r: 'decline',
  d: 'duplicate',
  s: 'snooze',
};

/** The action a key press asks for, if it is one; a key held with a modifier is someone else's. */
export function triageActionOf(event: {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
}): TriageAction | null {
  if (event.metaKey || event.ctrlKey || event.altKey) return null;
  return TRIAGE_KEYS[event.key] ?? null;
}

/** The item to show after moving by `step`, kept within the list. */
export function movedTo(current: number, step: number, length: number): number {
  if (length === 0) return 0;
  return Math.min(Math.max(current + step, 0), length - 1);
}

/** Up or down the list, from a key pressed while focus is on it. */
export function listArrow(key: string): number {
  if (key === 'ArrowDown') return 1;
  if (key === 'ArrowUp') return -1;
  return 0;
}

/**
 * Which item is open: the one chosen, wherever the list has moved it; or, once
 * it has been decided and left, the one that took its place.
 */
export function openAt(ids: readonly string[], chosenId: string | null, lastAt: number): number {
  const found = chosenId ? ids.indexOf(chosenId) : -1;
  return found >= 0 ? found : afterDecided(lastAt, ids.length);
}

/**
 * Which item to show once one has been decided and left the list: the one
 * that took its place, or the last if it was the last.
 */
export function afterDecided(index: number, lengthAfter: number): number {
  return lengthAfter === 0 ? 0 : Math.min(index, lengthAfter - 1);
}

/** "Filed by Intake bot, an agent" or "Filed by Sam Lee". */
export function filedByLine(
  createdBy: { name: string; kind: string },
  locale: Locale = 'en',
): string {
  const key = createdBy.kind === 'agent' ? 'triage.filedByAgent' : 'triage.filedBy';
  return translate(locale, key, { name: createdBy.name });
}

/** The header's count: "3 waiting", "Nothing waiting", with the snoozed ones after. */
export function waitingLine(
  waiting: number,
  snoozed: number,
  overdue = 0,
  locale: Locale = 'en',
): string {
  const parts = [
    waiting === 0
      ? translate(locale, 'triage.nothingWaiting')
      : translatePlural(locale, 'triage.waiting', waiting),
  ];
  if (overdue > 0) parts.push(translatePlural(locale, 'triage.late', overdue));
  if (snoozed > 0) parts.push(translatePlural(locale, 'triage.snoozed', snoozed));
  return parts.join(', ');
}

const HOUR_MS = 60 * 60 * 1000;
const HOURS_A_DAY = 24;

/**
 * How long each priority may wait for a decision: urgent work within four
 * hours, high within a day, the rest within two days, the target teams that
 * publish one tend to set for deciding.
 */
const TRIAGE_TARGET_HOURS: Readonly<Record<string, number>> = {
  URGENT: 4,
  HIGH: 24,
};
const TRIAGE_TARGET_DEFAULT_HOURS = 48;

/** How long an issue of this priority may wait in triage, in hours. */
function triageTargetHours(priority: string): number {
  return TRIAGE_TARGET_HOURS[priority] ?? TRIAGE_TARGET_DEFAULT_HOURS;
}

/** Whether an issue has waited past its priority's target. */
export function waitedTooLong(enteredAt: string | Date, now: number, priority = 'NONE'): boolean {
  return now - new Date(enteredAt).getTime() > triageTargetHours(priority) * HOUR_MS;
}

/** "the target is 4 hours", said for the mark's tooltip. */
export function targetWords(priority: string, locale: Locale = 'en'): string {
  const hours = triageTargetHours(priority);
  if (hours < HOURS_A_DAY) return translate(locale, 'triage.targetHours', { count: hours });
  const days = hours / HOURS_A_DAY;
  return days === 1
    ? translate(locale, 'triage.targetDay')
    : translate(locale, 'triage.targetDays', { count: days });
}

/** What the list under the field is: the model's suggestions, a search's results, or neither. */
export function matchesLine(
  query: string,
  loaded: boolean,
  found: number,
  failed = false,
  locale: Locale = 'en',
): string {
  const say = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  if (failed) return say('triage.matchFailed');
  if (!loaded) return say(query ? 'triage.searching' : 'triage.lookingLikely');
  if (query) {
    return found === 0
      ? translate(locale, 'triage.nothingMatches', { query })
      : translatePlural(locale, 'triage.matching', found);
  }
  return say(found === 0 ? 'triage.noLikely' : 'triage.likely');
}

/** What a key press does here: move by a step, ask for a decision, or nothing. */
export type KeyEffect =
  | { move: number }
  | { ask: Exclude<TriageAction, 'next' | 'previous'> }
  | null;

export function keyEffect(
  event: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean },
  mayDecide: boolean,
): KeyEffect {
  const action = triageActionOf(event);
  if (action === 'next') return { move: 1 };
  if (action === 'previous') return { move: -1 };
  if (!action || !mayDecide) return null;
  return { ask: action };
}
