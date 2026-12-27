import {
  type AskAction,
  type AskState,
  closingAction,
  mayActOnAsk,
  resolveMessageMentions,
} from '@robis/shared';
import { dateFormat } from '../../lib/i18n/format.ts';
import type { Locale } from '../../lib/i18n/locales.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { translate } from '../../lib/i18n/translate.ts';

/**
 * Asks from chat as people read them: the small mark beside the message,
 * who an ask goes to unless picked, what the reader can do with it, and
 * what waits in Needs you. Pure, so it is tested without a browser.
 */

/** An ask as the room and the home hold it. */
export type AskFacts = {
  askedById: string | null;
  askedByName: string | null;
  askedOfId: string;
  askedOfName: string;
  dueOn: string | null;
  state: AskState;
  resolvedAt: string | Date | null;
  resolvedById: string | null;
};

const DAY_MS = 86_400_000;
/** Within this many days ahead, a day reads as its weekday ("due Fri"). */
const WEEKDAY_WITHIN = 6;

/** Whole days from `from` to `to`, both `YYYY-MM-DD`. */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

function dayWord(day: string, options: Intl.DateTimeFormatOptions): string {
  return dateFormat({ ...options, timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));
}

/**
 * When an ask is needed by, short enough for a mark: "due today", "due
 * tomorrow", the weekday within the week ("due Fri"), a date further off
 * ("due 3 Jan"), and "overdue" once the day has passed.
 */
export function askDueWords(
  dueOn: string,
  today: string,
  locale: Locale = 'en',
): { text: string; late: boolean } {
  const days = daysBetween(today, dueOn);
  const say = (key: MessageKey, day?: string) => translate(locale, key, day ? { day } : undefined);
  if (days < 0) return { text: say('askDue.overdue'), late: true };
  if (days === 0) return { text: say('askDue.today'), late: false };
  if (days === 1) return { text: say('askDue.tomorrow'), late: false };
  if (days <= WEEKDAY_WITHIN) {
    return { text: say('askDue.on', dayWord(dueOn, { weekday: 'short' })), late: false };
  }
  return {
    text: say('askDue.on', dayWord(dueOn, { day: 'numeric', month: 'short' })),
    late: false,
  };
}

/** A person as a mark names them: "you" for the reader, otherwise their first name. */
function who(id: string | null, name: string | null, myId: string | null): string | null {
  if (id !== null && id === myId) return 'you';
  return name?.trim().split(/\s+/)[0] || name;
}

/**
 * The mark beside an asked message: "Asked of Mia, due Fri" while it
 * waits, then who closed it, "Answered by Mia" or "Resolved by Ada"; first
 * names, as people say them in a room (the whole names are on a hover).
 */
export function askMarkWords(ask: AskFacts, myId: string | null, today: string): string {
  if (ask.state === 'answered') return `Answered by ${who(ask.askedOfId, ask.askedOfName, myId)}`;
  if (ask.state === 'resolved') {
    const by = who(ask.resolvedById, ask.askedByName, myId);
    return by && ask.resolvedById !== null ? `Resolved by ${by}` : 'Resolved';
  }
  const asked = `Asked of ${who(ask.askedOfId, ask.askedOfName, myId)}`;
  return ask.dueOn ? `${asked}, ${askDueWords(ask.dueOn, today).text}` : asked;
}

const ACTION_LABELS: Record<AskAction, string> = {
  answer: 'Mark answered',
  resolve: 'Resolve',
  reopen: 'Reopen',
};

/**
 * What the reader may do with an ask, as a button, or null: the one asked
 * marks it answered, the asker resolves it, and either opens it again.
 */
export function askMarkAction(
  ask: AskFacts,
  myId: string | null,
): { action: AskAction; label: string; resolved: boolean } | null {
  if (!myId) return null;
  const closing = closingAction(ask, myId);
  if (closing) return { action: closing, label: ACTION_LABELS[closing], resolved: true };
  if (mayActOnAsk(ask, myId, 'reopen')) {
    return { action: 'reopen', label: ACTION_LABELS.reopen, resolved: false };
  }
  return null;
}

type Member = { userId: string; name: string; username: string };

/**
 * Who an ask goes to unless another is picked: the first member the
 * message @names who is not the reader, or nobody.
 */
export function defaultAskee(
  body: string,
  members: readonly Member[],
  myId: string | null,
): string | null {
  const named = resolveMessageMentions(
    body,
    members.map((member) => ({ ...member, id: member.userId })),
  );
  return named.find((member) => member.userId !== myId)?.userId ?? null;
}

/** Everyone an ask may go to: every member but the reader, by name. */
export function askChoices<T extends Member>(members: readonly T[], myId: string | null): T[] {
  return members
    .filter((member) => member.userId !== myId)
    .sort((a, b) => a.name.localeCompare(b.name));
}

type Waiting = { id: string; state: AskState; dueOn: string | null; createdAt: string | Date };

const time = (at: string | Date) => new Date(at).getTime();

/**
 * What Needs you lists: the asks still open, less any just closed here
 * (they fade out before the list is read again), what is due first and
 * undated last, then the newest.
 */
export function needsYouAsks<T extends Waiting>(
  asks: readonly T[],
  closed: ReadonlySet<string>,
): T[] {
  return asks
    .filter((ask) => ask.state === 'open' && !closed.has(ask.id))
    .sort((a, b) => {
      if (a.dueOn !== b.dueOn) {
        if (a.dueOn === null) return 1;
        if (b.dueOn === null) return -1;
        return a.dueOn < b.dueOn ? -1 : 1;
      }
      return time(b.createdAt) - time(a.createdAt);
    });
}
