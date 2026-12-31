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
};

/** An item on the agenda, ready to change. */
export function draftFrom(item: AgendaItem): DraftItem {
  return {
    key: item.id,
    id: item.id,
    title: item.title,
    purpose: item.purpose,
    minutes: item.minutes === null ? '' : String(item.minutes),
    presenter: item.presenter,
    document: item.document,
    notes: item.notes ?? '',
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
    };
  });
}

/** The item with some of its fields changed. */
export function withFields(draft: DraftItem, fields: Partial<Omit<DraftItem, 'key' | 'id'>>) {
  return { ...draft, ...fields };
}

/** Which of the meeting's papers, numbered from 1, a document is; null when it is none of them. */
export function paperNumber(documentId: string, paperIds: readonly string[]): number | null {
  const index = paperIds.indexOf(documentId);
  return index === -1 ? null : index + 1;
}
