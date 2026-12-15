/**
 * Asks from chat: a message turned into a question or a request for one
 * member, with a day it is needed by if there is one. It waits in their
 * Needs you until it is answered (by them) or resolved (by whoever asked),
 * and either of the two may open it again. Pure, so the server and the web
 * app decide the same way and it is tested without either.
 */

/** Where an ask stands: waiting, answered by the one asked, or resolved by the asker. */
export const ASK_STATES = ['open', 'answered', 'resolved'] as const;
export type AskState = (typeof ASK_STATES)[number];

/** What can be done to an ask: answer it, resolve it, or open it again. */
export type AskAction = 'answer' | 'resolve' | 'reopen';

/** Asks made in a minute by one person: someone working through a room, not a script. */
export const ASKS_PER_MINUTE = 30;

type AskFacts = {
  askedById: string | null;
  askedOfId: string;
  resolvedAt: Date | string | null;
  resolvedById: string | null;
};

/**
 * An ask's state from its row: open until someone closes it, answered when
 * the one asked closed it, resolved when anyone else did (the asker, or an
 * account since gone).
 */
export function askState(ask: AskFacts): AskState {
  if (!ask.resolvedAt) return 'open';
  return ask.resolvedById !== null && ask.resolvedById === ask.askedOfId ? 'answered' : 'resolved';
}

/**
 * Whether `userId` may do `action` to this ask: the one asked answers it,
 * the asker resolves it, and either opens a closed one again. Nobody else
 * in the room touches it; they only see it.
 */
export function mayActOnAsk(ask: AskFacts, userId: string, action: AskAction): boolean {
  const open = askState(ask) === 'open';
  const asked = ask.askedOfId === userId;
  const asker = ask.askedById !== null && ask.askedById === userId;
  switch (action) {
    case 'answer':
      return open && asked;
    case 'resolve':
      return open && asker;
    case 'reopen':
      return !open && (asked || asker);
  }
}

/** What closing an ask is called for this person, or null when they may not close it. */
export function closingAction(ask: AskFacts, userId: string): 'answer' | 'resolve' | null {
  if (mayActOnAsk(ask, userId, 'answer')) return 'answer';
  if (mayActOnAsk(ask, userId, 'resolve')) return 'resolve';
  return null;
}

/**
 * What closing an ask (`resolved`) or opening it again does for this
 * person: changes it, leaves it as it already is (a second press), or is
 * refused (they are neither the asker nor the one asked).
 */
export function askChange(
  ask: AskFacts,
  userId: string,
  resolved: boolean,
): 'change' | 'unchanged' | 'refused' {
  const party = ask.askedOfId === userId || (ask.askedById !== null && ask.askedById === userId);
  if (!party) return 'refused';
  if (resolved === (askState(ask) !== 'open')) return 'unchanged';
  const action = resolved ? closingAction(ask, userId) : 'reopen';
  return action && mayActOnAsk(ask, userId, action) ? 'change' : 'refused';
}

/**
 * Why a new ask on a message is refused, or null when it may be made:
 * asking yourself is a note, not an ask, and a message holds one open ask
 * at a time (a closed one is replaced).
 */
export function askRefusal(
  input: { askerId: string; askedOfId: string },
  existing: AskFacts | null,
): 'self' | 'already_asked' | null {
  if (input.askerId === input.askedOfId) return 'self';
  if (existing && askState(existing) === 'open') return 'already_asked';
  return null;
}
