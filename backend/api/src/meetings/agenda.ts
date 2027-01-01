import {
  type AuditActor,
  documents,
  documentVisibleTo,
  type Executor,
  meetingAgendaItems,
  meetings,
  memberNow,
  recordAudit,
  type Tx,
  users,
  workspaceMembers,
} from '@robis/database';
import {
  type AgendaPurpose,
  agendaTimes,
  closedAgendaRefusal,
  offersOwnPaper,
  paperDueOf,
  shownAgendaItem,
} from '@robis/shared';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { ApiError } from '../errors.ts';
import { seatsOfferedIn } from '../organization/store.ts';
import { type ConsentViewer, consentSummary, standingConsentMotion } from './agenda-consent.ts';
import type { PaperMeeting } from './papers.ts';
import { papersDueMeeting, papersDueSummary } from './papers-due.ts';

/**
 * A meeting's agenda: its items in order, each with what it is for, its
 * minutes, who brings it and the document it rests on. A linked document
 * keeps its own access: a reader who may not open it sees the item
 * without it, and an editor who may not open it keeps it on save when the
 * item comes back with its id and no document of its own. A save replaces
 * the whole list in one go. An item may be on the consent agenda
 * (`agenda-consent.ts`), and taken out of it for discussion. In
 * organization mode an item may instead be discussed in closed session:
 * only members and up read its title, notes, presenter and document.
 * With a papers deadline (`papers-due.ts`), an item still waiting for its
 * paper is marked due, then late. Its presenter may link that paper
 * themselves (`agenda-paper.ts`).
 */

/** One item as a save asks for it. */
export type AgendaItemInput = {
  id?: string | undefined;
  title: string;
  purpose: AgendaPurpose;
  minutes?: number | null | undefined;
  presenterId?: string | null | undefined;
  documentId?: string | null | undefined;
  notes: string | null;
  consent: boolean;
  closed: boolean;
};

/** Who took a consent item out. */
const puller = alias(users, 'puller');

/** The meeting's start and length, which the items' times run from. */
async function meetingClock(db: Executor, workspaceId: string, meetingId: string) {
  const [meeting] = await db
    .select({ startsAt: meetings.startsAt, durationMinutes: meetings.durationMinutes })
    .from(meetings)
    .where(and(eq(meetings.id, meetingId), eq(meetings.workspaceId, workspaceId)));
  if (!meeting) throw ApiError.notFound('Meeting not found');
  return meeting;
}

/** The items in order, each document only where the viewer may open it. */
function itemRows(db: Executor, workspaceId: string, meetingId: string, viewerId: string) {
  return db
    .select({
      id: meetingAgendaItems.id,
      position: meetingAgendaItems.position,
      title: meetingAgendaItems.title,
      purpose: meetingAgendaItems.purpose,
      minutes: meetingAgendaItems.minutes,
      presenterId: meetingAgendaItems.presenterId,
      presenterName: users.name,
      documentId: documents.id,
      documentTitle: documents.title,
      // Linked at all, whether or not this viewer may open it: no paper waits.
      hasDocument: sql<boolean>`${meetingAgendaItems.documentId} is not null`,
      notes: meetingAgendaItems.notes,
      startedAt: meetingAgendaItems.startedAt,
      endedAt: meetingAgendaItems.endedAt,
      consent: meetingAgendaItems.consent,
      closed: meetingAgendaItems.closed,
      pulledById: puller.id,
      pulledByName: puller.name,
      pulledAt: meetingAgendaItems.pulledAt,
    })
    .from(meetingAgendaItems)
    .leftJoin(users, eq(users.id, meetingAgendaItems.presenterId))
    .leftJoin(puller, eq(puller.id, meetingAgendaItems.pulledBy))
    .leftJoin(
      documents,
      and(
        eq(documents.id, meetingAgendaItems.documentId),
        eq(documents.workspaceId, workspaceId),
        documentVisibleTo(viewerId),
      ),
    )
    .where(
      and(
        eq(meetingAgendaItems.workspaceId, workspaceId),
        eq(meetingAgendaItems.meetingId, meetingId),
      ),
    )
    .orderBy(asc(meetingAgendaItems.position));
}

type ItemRow = Awaited<ReturnType<typeof itemRows>>[number];

/** Who took an item out of the consent agenda, and when; null while it stays on. */
function pulledOf(row: ItemRow) {
  if (!row.pulledAt) return null;
  const by =
    row.pulledById && row.pulledByName ? { id: row.pulledById, name: row.pulledByName } : null;
  return { by, at: row.pulledAt.toISOString() };
}

/** One item as the agenda answer gives it, before a closed session hides it. */
function itemOf(row: ItemRow, startsAt: string) {
  return {
    id: row.id,
    position: row.position,
    title: row.title,
    purpose: row.purpose,
    minutes: row.minutes,
    presenter:
      row.presenterId && row.presenterName
        ? { id: row.presenterId, name: row.presenterName }
        : null,
    document:
      row.documentId && row.documentTitle !== null
        ? { id: row.documentId, title: row.documentTitle }
        : null,
    notes: row.notes,
    closed: row.closed,
    startsAt,
    startedAt: row.startedAt?.toISOString() ?? null,
    endedAt: row.endedAt?.toISOString() ?? null,
    consent: row.consent,
    pulled: pulledOf(row),
  };
}

/**
 * A meeting's agenda as the viewer reads it at `now`: a closed session
 * item in full only for one who `readsClosed` (members and up, never an
 * agent), and its paper's deadline only then too; each item the viewer
 * presents says whether they may add its paper themselves.
 */
export async function agendaOf(
  db: Executor,
  workspaceId: string,
  meetingId: string,
  viewer: { id: string; agent: boolean; canEdit: boolean; readsClosed: boolean } & ConsentViewer,
  now: Date = new Date(),
) {
  const [clock, rows, motion, due] = await Promise.all([
    meetingClock(db, workspaceId, meetingId),
    itemRows(db, workspaceId, meetingId, viewer.id),
    standingConsentMotion(db, workspaceId, meetingId),
    papersDueMeeting(db, workspaceId, meetingId),
  ]);
  const timing = agendaTimes(clock.startsAt, rows, clock.durationMinutes);
  const running = rows.find((row) => row.startedAt && !row.endedAt);
  return {
    items: rows.map((row, index) =>
      shownAgendaItem(
        {
          ...itemOf(row, timing.starts[index] ?? clock.startsAt.toISOString()),
          paperDue: paperDueOf(due, row, viewer.readsClosed, now),
          ownPaper: offersOwnPaper(viewer, row, due, now),
        },
        viewer.readsClosed,
      ),
    ),
    canEdit: viewer.canEdit,
    totalMinutes: timing.totalMinutes,
    meetingMinutes: clock.durationMinutes,
    running: running?.startedAt
      ? { itemId: running.id, startedAt: running.startedAt.toISOString() }
      : null,
    consent: consentSummary(rows, motion, { mayPull: viewer.mayPull, mayMove: viewer.mayMove }),
    ...papersDueSummary(due),
  };
}

/** Of these documents, the ones in the workspace the editor may open, with whether each is a draft. */
async function openable(tx: Tx, workspaceId: string, ids: readonly string[], viewerId: string) {
  if (ids.length === 0) return new Map<string, boolean>();
  const rows = await tx
    .select({ id: documents.id, draft: documents.draft })
    .from(documents)
    .where(
      and(
        eq(documents.workspaceId, workspaceId),
        inArray(documents.id, [...ids]),
        documentVisibleTo(viewerId),
      ),
    );
  return new Map(rows.map((row) => [row.id, row.draft]));
}

/** Of these people, the ones in the workspace today. */
async function membersNow(tx: Tx, workspaceId: string, ids: readonly string[]) {
  if (ids.length === 0) return new Set<string>();
  const rows = await tx
    .select({ userId: workspaceMembers.userId })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        inArray(workspaceMembers.userId, [...ids]),
        memberNow(),
      ),
    );
  return new Set(rows.map((row) => row.userId));
}

type CurrentItem = {
  id: string;
  presenterId: string | null;
  documentId: string | null;
  createdAt: Date;
  startedAt: Date | null;
  endedAt: Date | null;
  pulledBy: string | null;
  pulledAt: Date | null;
};

/**
 * The document an item ends up linked to: the one named, which must be a
 * published document the editor may open; else, for an item already on
 * the agenda, a document the editor may not open stays; else none.
 */
function linkedDocument(
  item: AgendaItemInput,
  before: CurrentItem | undefined,
  seen: ReadonlyMap<string, boolean>,
): string | null {
  if (item.documentId) {
    if (!seen.has(item.documentId)) {
      throw ApiError.badRequest(
        'An agenda item’s document must be one in this workspace that you can open',
        'agenda_document_not_found',
      );
    }
    if (seen.get(item.documentId)) {
      throw ApiError.badRequest(
        'Publish a draft before linking it to the agenda',
        'agenda_document_is_draft',
      );
    }
    return item.documentId;
  }
  const kept = before?.documentId ?? null;
  return kept && !seen.has(kept) ? kept : null;
}

/**
 * Refuse a presenter who is not in the workspace today, unless the item
 * already on the agenda had them, so an agenda whose presenter has since
 * left still saves.
 */
function assertPresenters(
  items: readonly AgendaItemInput[],
  current: ReadonlyMap<string, CurrentItem>,
  members: ReadonlySet<string>,
) {
  const stranger = items.some((item) => {
    if (!item.presenterId || members.has(item.presenterId)) return false;
    const before = item.id ? current.get(item.id) : undefined;
    return before?.presenterId !== item.presenterId;
  });
  if (stranger) {
    throw ApiError.badRequest(
      'A presenter must be someone in this workspace',
      'presenter_not_member',
    );
  }
}

/** A consent item keeps being taken out; an item no longer on the consent agenda is not. */
function pullKept(item: AgendaItemInput, before: CurrentItem | undefined) {
  const kept = item.consent && before?.pulledAt ? before : null;
  return {
    consent: item.consent,
    pulledBy: kept?.pulledBy ?? null,
    pulledAt: kept?.pulledAt ?? null,
  };
}

/** The consent agenda as it stands: its items in order, each with its title and whether it was taken out. */
function consentShape(
  rows: readonly { id?: string | undefined; title: string; consent: boolean; pulled: boolean }[],
) {
  return JSON.stringify(
    rows.filter((row) => row.consent).map((row) => [row.id ?? null, row.title, row.pulled]),
  );
}

/**
 * While its consent agenda stands as a motion, a save keeps the consent
 * items as the motion lists them: the same items, in the same order, with
 * the same titles and the same ones taken out. Everything else may change.
 */
async function assertConsentKept(
  tx: Tx,
  ids: { workspaceId: string; meetingId: string },
  current: readonly { id: string; title: string; consent: boolean; pulledAt: Date | null }[],
  items: readonly AgendaItemInput[],
) {
  const before = consentShape(current.map((row) => ({ ...row, pulled: row.pulledAt !== null })));
  const byId = new Map(current.map((row) => [row.id, row]));
  const after = consentShape(
    items.map((item) => ({
      ...item,
      pulled: Boolean(item.consent && item.id && byId.get(item.id)?.pulledAt),
    })),
  );
  if (before === after) return;
  if (await standingConsentMotion(tx, ids.workspaceId, ids.meetingId)) {
    throw ApiError.conflict(
      'The consent agenda is moved as a motion, so its items stay as they are until it is decided or withdrawn',
      'consent_moved',
    );
  }
}

const CLOSED_REFUSALS = {
  closed_not_consent: 'A closed session item cannot also be on the consent agenda',
  closed_needs_organization: 'Only in organization mode may an item be discussed in closed session',
} as const;

/**
 * Refuse any save over closed items from an editor who may not read them,
 * a closed item that is also a consent item, and an item newly marked
 * closed while organization mode is off. An item already closed
 * may stay closed, so an agenda still saves once the mode is off.
 */
async function assertClosedAllowed(
  tx: Tx,
  workspaceId: string,
  current: readonly { id: string; closed: boolean }[],
  items: readonly AgendaItemInput[],
  readsClosed: boolean,
) {
  // Whoever may not read closed items would save over words they never
  // saw, or lift the mark, so they edit no such agenda. Today only members
  // and up set an agenda, so this guards a future role.
  if (!readsClosed && [...current, ...items].some((item) => item.closed)) {
    throw new ApiError(
      403,
      'closed_needs_member',
      'Only members, admins and owners edit an agenda with a closed session item',
    );
  }
  if (!items.some((item) => item.closed)) return;
  const closedBefore = new Set(current.flatMap((row) => (row.closed ? [row.id] : [])));
  const checked = items.map((item) => ({
    closed: item.closed,
    consent: item.consent,
    wasClosed: item.id !== undefined && closedBefore.has(item.id),
  }));
  const refusal = closedAgendaRefusal(checked, await seatsOfferedIn(tx, workspaceId));
  if (refusal) throw ApiError.badRequest(CLOSED_REFUSALS[refusal], refusal);
}

/**
 * Set a meeting's agenda, in order, inside the caller's transaction with
 * the meeting locked: the items before go and the ones asked for take
 * their places. An item sent back with its id keeps that id, when it was
 * added, when it ran in the meeting, a document the editor may not open,
 * and, while it stays a consent item, being taken out of the consent
 * agenda; a new item has not run, nor been taken out.
 */
export async function setAgenda(
  tx: Tx,
  actor: AuditActor & { id: string },
  change: {
    workspaceId: string;
    meeting: PaperMeeting;
    items: readonly AgendaItemInput[];
    /** Whether the editor may read closed session items. */
    readsClosed: boolean;
  },
) {
  const { workspaceId, meeting, items, readsClosed } = change;
  const currentRows = await tx
    .select({
      id: meetingAgendaItems.id,
      presenterId: meetingAgendaItems.presenterId,
      documentId: meetingAgendaItems.documentId,
      createdAt: meetingAgendaItems.createdAt,
      startedAt: meetingAgendaItems.startedAt,
      endedAt: meetingAgendaItems.endedAt,
      pulledBy: meetingAgendaItems.pulledBy,
      pulledAt: meetingAgendaItems.pulledAt,
      title: meetingAgendaItems.title,
      consent: meetingAgendaItems.consent,
      closed: meetingAgendaItems.closed,
    })
    .from(meetingAgendaItems)
    .where(
      and(
        eq(meetingAgendaItems.workspaceId, workspaceId),
        eq(meetingAgendaItems.meetingId, meeting.id),
      ),
    )
    .orderBy(asc(meetingAgendaItems.position));
  await assertClosedAllowed(tx, workspaceId, currentRows, items, readsClosed);
  await assertConsentKept(tx, { workspaceId, meetingId: meeting.id }, currentRows, items);
  const current = new Map(currentRows.map((row) => [row.id, row]));
  const named = items.flatMap((item) => (item.documentId ? [item.documentId] : []));
  const linked = currentRows.flatMap((row) => (row.documentId ? [row.documentId] : []));
  const seen = await openable(tx, workspaceId, [...new Set([...named, ...linked])], actor.id);
  const presenters = items.flatMap((item) => (item.presenterId ? [item.presenterId] : []));
  assertPresenters(items, current, await membersNow(tx, workspaceId, [...new Set(presenters)]));

  const now = new Date();
  const rows = items.map((item, position) => {
    const before = item.id ? current.get(item.id) : undefined;
    return {
      // Kept as they were: its id, when it was added, and when it ran.
      ...(before
        ? {
            id: before.id,
            createdAt: before.createdAt,
            startedAt: before.startedAt,
            endedAt: before.endedAt,
          }
        : {}),
      meetingId: meeting.id,
      workspaceId,
      position,
      title: item.title,
      purpose: item.purpose,
      minutes: item.minutes ?? null,
      presenterId: item.presenterId ?? null,
      documentId: linkedDocument(item, before, seen),
      notes: item.notes,
      closed: item.closed,
      ...pullKept(item, before),
      updatedAt: now,
    };
  });

  await tx
    .delete(meetingAgendaItems)
    .where(
      and(
        eq(meetingAgendaItems.workspaceId, workspaceId),
        eq(meetingAgendaItems.meetingId, meeting.id),
      ),
    );
  if (rows.length > 0) await tx.insert(meetingAgendaItems).values(rows);

  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'meeting',
    entityId: meeting.id,
    eventType: 'meeting.agenda_set',
    payload: { title: meeting.title, count: rows.length },
  });
}
