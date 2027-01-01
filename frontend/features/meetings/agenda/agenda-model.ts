import { AGENDA_ITEM_MINUTES_MAX, type AgendaPurpose } from '@robis/shared';
import type { AgendaItem, AgendaItemBody, PreviousAgenda } from './use-agenda.ts';

/**
 * A meeting's agenda without React: the items an editor works on before
 * saving them, what is wrong with them, and how an item points at the
 * meeting's papers. Every change returns new values; none changes what it
 * is given.
 */

/** An item as the editor holds it: its fields as typed. */
export type DraftItem = {
  /** A key for the list, fixed for the item's life in the editor. */
  key: string;
  /** Its id when it is already on the agenda. */
  id: string | null;
  title: string;
  purpose: AgendaPurpose;
  /** The minutes as typed: empty for none. */
  minutes: string;
  presenter: { id: string; name: string } | null;
  document: { id: string; title: string } | null;
  notes: string;
  /** On the consent agenda. */
  consent: boolean;
  /** Discussed in closed session (organization mode); never with `consent`. */
  closed: boolean;
};

/** An item on the agenda, ready to change. */
export function draftFrom(item: AgendaItem): DraftItem {
  return {
    key: item.id,
    id: item.id,
    // An editor reads every item in full; the empty title is never sent.
    title: item.title ?? '',
    purpose: item.purpose,
    minutes: item.minutes === null ? '' : String(item.minutes),
    presenter: item.presenter,
    document: item.document,
    notes: item.notes ?? '',
    consent: item.consent,
    closed: item.closed,
  };
}

/**
 * The meeting before's items as new ones for this agenda, keyed from
 * `keyFrom` on: no ids, so the save adds them, and no documents, as each
 * meeting has its own papers.
 */
export function draftsFromPrevious(items: PreviousAgenda['items'], keyFrom: number): DraftItem[] {
  return items.map((item, index) => ({
    key: `copied-${keyFrom + index}`,
    id: null,
    title: item.title,
    purpose: item.purpose,
    minutes: item.minutes === null ? '' : String(item.minutes),
    presenter: item.presenter,
    document: null,
    notes: item.notes ?? '',
    consent: item.consent,
    closed: item.closed,
  }));
}

/** A new, empty item. */
export function blankDraft(key: string): DraftItem {
  return {
    key,
    id: null,
    title: '',
    purpose: 'discussion',
    minutes: '',
    presenter: null,
    document: null,
    notes: '',
    consent: false,
    closed: false,
  };
}

/** The minutes typed, as a number; null for none; 'invalid' for anything else. */
export function minutesValue(typed: string): number | null | 'invalid' {
  const text = typed.trim();
  if (text === '') return null;
  if (!/^\d+$/.test(text)) return 'invalid';
  const minutes = Number(text);
  return minutes >= 1 && minutes <= AGENDA_ITEM_MINUTES_MAX ? minutes : 'invalid';
}

export type DraftProblem = { kind: 'title' | 'minutes'; number: number };

/** The first item that cannot be saved as it is, numbered from 1, and why; null when all can. */
export function draftProblem(drafts: readonly DraftItem[]): DraftProblem | null {
  for (const [index, draft] of drafts.entries()) {
    if (draft.title.trim() === '') return { kind: 'title', number: index + 1 };
    if (minutesValue(draft.minutes) === 'invalid') return { kind: 'minutes', number: index + 1 };
  }
  return null;
}

/**
 * The items as the save sends them. An item already on the agenda goes
 * with its id, so a document only the server can see stays linked to it.
 */
export function draftsToBody(drafts: readonly DraftItem[]): AgendaItemBody[] {
  return drafts.map((draft) => {
    const minutes = minutesValue(draft.minutes);
    const notes = draft.notes.trim();
    return {
      ...(draft.id ? { id: draft.id } : {}),
      title: draft.title.trim(),
      purpose: draft.purpose,
      minutes: minutes === 'invalid' ? null : minutes,
      presenterId: draft.presenter?.id ?? null,
      documentId: draft.document?.id ?? null,
      notes: notes === '' ? null : notes,
      consent: draft.consent,
      closed: draft.closed,
    };
  });
}

/**
 * The item with some of its fields changed. A closed session item is
 * never on the consent agenda: turning one on turns the other off.
 */
export function withFields(draft: DraftItem, fields: Partial<Omit<DraftItem, 'key' | 'id'>>) {
  const next = { ...draft, ...fields };
  if (fields.closed) return { ...next, consent: false };
  if (fields.consent) return { ...next, closed: false };
  return next;
}

/**
 * Whether the editor offers Closed session for this item: in organization
 * mode, or for an item already closed, so it can be opened again.
 */
export function closedOffered(draft: DraftItem, organizationMode: boolean): boolean {
  return organizationMode || draft.closed;
}

/** Which of the meeting's papers, numbered from 1, a document is; null when it is none of them. */
export function paperNumber(documentId: string, paperIds: readonly string[]): number | null {
  const index = paperIds.indexOf(documentId);
  return index === -1 ? null : index + 1;
}

/** An item with its number on the whole agenda, from 1. */
export type NumberedItem = { item: AgendaItem; number: number };

/**
 * The agenda split for reading: the consent items still on the consent
 * agenda, grouped first, then every other item in order (one taken out
 * for discussion among them). Each keeps its number on the whole agenda.
 */
export function consentGroups(items: readonly AgendaItem[]): {
  consent: NumberedItem[];
  rest: NumberedItem[];
} {
  const numbered = items.map((item, index) => ({ item, number: index + 1 }));
  const onIt = ({ item }: NumberedItem) => item.consent && item.pulled === null;
  return { consent: numbered.filter(onIt), rest: numbered.filter((one) => !onIt(one)) };
}

/** The id a meeting's agenda is found by, in a link that opens it: `agenda-<meeting id>`. */
export const agendaAnchor = (meetingId: string) => `agenda-${meetingId}`;

/**
 * The id of an item's own paper picker, in a link that opens the agenda
 * there (Your day's papers to hand in): `agenda-<meeting id>-paper-<item id>`.
 */
export const ownPaperAnchor = (meetingId: string, itemId: string) =>
  `${agendaAnchor(meetingId)}-paper-${itemId}`;

/** Whether the address's `#…` opens this meeting's agenda: at the agenda, or at one item's paper. */
export function agendaOpensAt(hash: string, meetingId: string): boolean {
  const agenda = `#${agendaAnchor(meetingId)}`;
  return hash === agenda || hash.startsWith(`${agenda}-paper-`);
}

/** Whether the address's `#…` opens this item's own paper picker. */
export function ownPaperOpensAt(hash: string, meetingId: string, itemId: string): boolean {
  return hash === `#${ownPaperAnchor(meetingId, itemId)}`;
}

/** What a presenter's button does: add their paper, or change the one they can see linked. */
export function ownPaperAction(item: Pick<AgendaItem, 'document'>): 'add' | 'change' {
  return item.document ? 'change' : 'add';
}
