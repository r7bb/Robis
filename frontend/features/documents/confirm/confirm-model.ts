/**
 * What the read and confirm section shows, worked out from the round as
 * the API sends it: plain functions, so the tests read them without a page.
 */

type Me = { asked: boolean; confirmedAt: string | null };
type Round = { closedAt: string | null; me: Me };
type Answer = { round: Round | null; canManage: boolean };

/** The asked person's part: nothing, the ask with its button, or that they confirmed. */
export type ViewerPart = 'none' | 'asked' | 'confirmed';

/** The manager's part: nothing, the way to ask, or the round open or last closed. */
export type ManagerPart = 'none' | 'ask' | 'open' | 'closed';

/** What the section holds for this reader of a document, published or a draft. */
export function sectionParts(
  answer: Answer | undefined,
  draft: boolean,
): { viewer: ViewerPart; manager: ManagerPart } {
  if (!answer || draft) return { viewer: 'none', manager: 'none' };
  const { round, canManage } = answer;
  const open = round !== null && round.closedAt === null;
  const viewer: ViewerPart =
    open && round.me.asked ? (round.me.confirmedAt === null ? 'asked' : 'confirmed') : 'none';
  if (!canManage) return { viewer, manager: 'none' };
  if (!round) return { viewer, manager: 'ask' };
  return { viewer, manager: open ? 'open' : 'closed' };
}

/** A round's people, split into those who confirmed and those who have not, each in name order. */
export function splitPeople<T extends { confirmedAt: string | null }>(
  people: readonly T[],
): { confirmed: T[]; waiting: T[] } {
  return {
    confirmed: people.filter((person) => person.confirmedAt !== null),
    waiting: people.filter((person) => person.confirmedAt === null),
  };
}

/** A document to confirm on Your day: past its due day, or not (or with no day). */
export function dayStanding(dueOn: string | null, today: string): 'overdue' | 'due' | 'open' {
  if (dueOn === null) return 'open';
  return dueOn < today ? 'overdue' : 'due';
}
