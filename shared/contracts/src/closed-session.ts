import { can, type Role } from './rbac.ts';

/**
 * Closed session agenda items (organization mode): matters a board
 * discusses apart, such as personnel, legal advice or negotiations. Only
 * members and up, people not agents, read such an item's title, notes,
 * presenter and document, as other organization registers are read
 * (`reimbursement:file`). Everyone else who reads the meeting sees that a
 * closed item is on the agenda, when it starts and how long it takes, and
 * nothing it says. Kept here so the API, the web app and the tests agree.
 */

/** Whether a reader reads closed session items in full: members and up, never an agent. */
export function readsClosedSession(reader: { role: Role; agent: boolean }): boolean {
  return !reader.agent && can(reader.role, 'reimbursement:file');
}

/** The fields of an agenda item that a closed session hides. */
type Hideable = {
  closed: boolean;
  title: string;
  notes: string | null;
  presenter: unknown;
  document: unknown;
};

/** An item as a reader is given it: what a closed session hides is null where it is hidden. */
export type ShownAgendaItem<T extends Hideable> = Omit<
  T,
  'title' | 'notes' | 'presenter' | 'document'
> & {
  title: string | null;
  notes: string | null;
  presenter: T['presenter'] | null;
  document: T['document'] | null;
};

/**
 * An agenda item as this reader sees it: in full for an open item or a
 * full reader; otherwise with no title, notes, presenter or document.
 */
export function shownAgendaItem<T extends Hideable>(
  item: T,
  readsClosed: boolean,
): ShownAgendaItem<T> {
  if (!item.closed || readsClosed) return item;
  return { ...item, title: null, notes: null, presenter: null, document: null };
}

/** Why an agenda with closed items cannot be saved. */
export type ClosedAgendaRefusal = 'closed_not_consent' | 'closed_needs_organization';

/**
 * Why these items cannot be saved, or null when they can: a closed item
 * is never also a consent item, and only organization mode marks an item
 * closed. An item already closed may stay closed once organization mode
 * is off, so its agenda can still be edited.
 */
export function closedAgendaRefusal(
  items: readonly { closed: boolean; consent: boolean; wasClosed: boolean }[],
  organizationMode: boolean,
): ClosedAgendaRefusal | null {
  if (items.some((item) => item.closed && item.consent)) return 'closed_not_consent';
  if (!organizationMode && items.some((item) => item.closed && !item.wasClosed)) {
    return 'closed_needs_organization';
  }
  return null;
}
