import type { MessageKey } from '../../lib/i18n/messages/en.ts';

/**
 * The words and choices of a board's People section (private boards), kept
 * apart from the dialog so they can be tested without a browser.
 */

export type AccessEventKind = 'made_private' | 'made_public' | 'added' | 'removed' | 'admin_joined';

/** The sentence each change to who may read a board reads as. */
export const ACCESS_EVENT_KEYS: Record<AccessEventKind, MessageKey> = {
  made_private: 'boardPeople.event.madePrivate',
  made_public: 'boardPeople.event.madePublic',
  added: 'boardPeople.event.added',
  removed: 'boardPeople.event.removed',
  admin_joined: 'boardPeople.event.adminJoined',
};

type Person = { userId: string; name: string };

/** Everyone in the workspace who is not on the board yet, by name, to add from. */
export function addablePeople<P extends Person>(
  members: readonly P[],
  onBoard: readonly { userId: string }[],
): P[] {
  const on = new Set(onBoard.map((person) => person.userId));
  return members
    .filter((member) => !on.has(member.userId))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Who to keep on a board made private: those ticked, and only those still
 * offered (someone ticked, then gone from the list, is not sent).
 */
export function keptOnBoard(losing: readonly Person[], ticked: ReadonlySet<string>): string[] {
  return losing.filter((person) => ticked.has(person.userId)).map((person) => person.userId);
}

/** Whether someone on the board may be taken off by this viewer: their own seat, or as a manager. */
export function mayTakeOff(
  person: { userId: string },
  viewer: { id: string | null; canManage: boolean },
): boolean {
  return person.userId === viewer.id || viewer.canManage;
}
