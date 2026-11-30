/**
 * The triage inbox's keys and words, kept apart from the page so they can be
 * tested without a browser.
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
export function filedByLine(createdBy: { name: string; kind: string }): string {
  return createdBy.kind === 'agent'
    ? `Filed by ${createdBy.name}, an agent`
    : `Filed by ${createdBy.name}`;
}

/** The header's count: "3 waiting", "Nothing waiting", with the snoozed ones after. */
export function waitingLine(waiting: number, snoozed: number, overdue = 0): string {
  const head = waiting === 0 ? 'Nothing waiting' : `${waiting} waiting`;
  const late = overdue === 0 ? '' : `, ${overdue} past ${overdue === 1 ? 'its' : 'their'} target`;
  return snoozed === 0 ? `${head}${late}` : `${head}${late}, ${snoozed} snoozed`;
}

const HOUR_MS = 60 * 60 * 1000;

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
export function targetWords(priority: string): string {
  const hours = triageTargetHours(priority);
  if (hours < 24) return `the target is ${hours} hours`;
  const days = hours / 24;
  return `the target is ${days === 1 ? 'a day' : `${days} days`}`;
}

/** What the list under the field is: the model's suggestions, a search's results, or neither. */
export function matchesLine(query: string, loaded: boolean, found: number, failed = false): string {
  if (failed) return 'Could not look just now. Try a key or a few words.';
  if (!loaded) return query ? 'Searching…' : 'Looking for likely originals…';
  if (query) return found === 0 ? `Nothing matches “${query}”.` : `${found} matching`;
  return found === 0
    ? 'No likely originals found. Search by key or words.'
    : 'Likely originals, most alike first';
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
