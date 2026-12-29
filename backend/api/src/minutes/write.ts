import {
  type AuditActor,
  appendUpdate,
  documents,
  loadDocument,
  meetings,
  minutes,
  minutesVersions,
  motions,
  recordAudit,
  type Tx,
} from '@robis/database';
import {
  draftMinutes as draftText,
  type Locale,
  type MinutesAction,
  MOTION_CLOSED_STATES,
  minutesTitle,
} from '@robis/shared';
import { and, eq, notInArray } from 'drizzle-orm';
import * as Y from 'yjs';
import { ApiError } from '../errors.ts';
import {
  isChair,
  type MeetingRow,
  type MotionRow,
  meetingIn,
  type Viewer,
} from '../motions/store.ts';
import type { ProofKeys } from '../proofs/signing.ts';
import { startDocument } from '../routes/documents.ts';
import { meetingRecord } from './record.ts';
import { minutesContentHash, signMinutes } from './sign.ts';
import { approvedText, type MinutesRow, minutesIn, minutesOfMeeting } from './store.ts';

/**
 * Minutes' writes (O5), each inside the caller's transaction with its
 * audit event. The chair drafts and submits; a motion at a later meeting,
 * adopted, approves or corrects them, which is the only way their words
 * change once approved: the correction is written into the document past
 * the lock, inside the transaction that holds the minutes, and becomes the
 * next signed version beside the ones before it.
 */

type Actor = AuditActor & { id: string };

/** What the caller tells open pages and gateways once the transaction is done. */
export type MinutesChanged = {
  meetingId: string;
  documentId: string;
  /** The stored edit a correction wrote, for gateways with the document open. */
  seq: number | null;
};

function event(
  tx: Tx,
  actor: AuditActor,
  row: Pick<MinutesRow, 'id' | 'workspaceId' | 'meetingId' | 'documentId'>,
  eventType: string,
  payload: Record<string, unknown>,
) {
  return recordAudit(tx, actor, {
    workspaceId: row.workspaceId,
    entityType: 'minutes',
    entityId: row.id,
    eventType,
    payload: { meetingId: row.meetingId, documentId: row.documentId, ...payload },
  });
}

function assertChair(meeting: MeetingRow, viewer: Viewer) {
  if (!isChair(meeting, viewer)) {
    throw ApiError.forbidden(
      'Only the chair (the meeting’s organiser, or an admin) drafts and submits its minutes',
    );
  }
}

/** Draft a meeting's minutes from its record, in the drafter's language. */
export async function draftMinutes(
  tx: Tx,
  actor: Actor,
  ask: {
    workspaceId: string;
    viewer: Viewer;
    user: { id: string; kind: string };
    meetingId: string;
    locale: Locale;
  },
): Promise<MinutesChanged & { id: string }> {
  const { workspaceId, viewer } = ask;
  const meeting = await meetingIn(tx, workspaceId, ask.meetingId);
  assertChair(meeting, viewer);
  if (meeting.canceledAt) throw ApiError.conflict('That meeting was cancelled', 'meeting_canceled');
  if (await minutesOfMeeting(tx, workspaceId, meeting.id)) {
    throw ApiError.conflict('This meeting’s minutes are drafted already', 'minutes_exist');
  }
  const { record } = await meetingRecord(tx, workspaceId, meeting.id, viewer);
  // At the top level, on no board: minutes are never moved, so never go with a board.
  const document = await startDocument(tx, actor, {
    user: ask.user,
    workspaceId,
    input: { title: minutesTitle(meeting.title, ask.locale), kind: 'text' },
    text: draftText(record, ask.locale),
  });
  const [made] = await tx
    .insert(minutes)
    .values({ workspaceId, meetingId: meeting.id, documentId: document.id, draftedBy: actor.id })
    .onConflictDoNothing()
    .returning();
  // Drafted a moment ago by another request: the unique key held.
  if (!made) throw ApiError.conflict('This meeting’s minutes are drafted already', 'minutes_exist');
  await event(tx, actor, made, 'minutes.drafted', { title: meeting.title });
  return { id: made.id, meetingId: meeting.id, documentId: document.id, seq: null };
}

/** Submit drafted minutes for approval at a later meeting: the chair's. */
export async function submitMinutes(
  tx: Tx,
  actor: Actor,
  ask: { workspaceId: string; viewer: Viewer; minutesId: string },
): Promise<MinutesChanged> {
  const row = await minutesIn(tx, ask.workspaceId, ask.minutesId, { lock: true });
  const meeting = await meetingIn(tx, ask.workspaceId, row.meetingId);
  assertChair(meeting, ask.viewer);
  if (row.state !== 'draft') {
    throw ApiError.conflict('These minutes were submitted already', 'minutes_not_draft');
  }
  const now = new Date();
  await tx
    .update(minutes)
    .set({ state: 'submitted', submittedAt: now, updatedAt: now })
    .where(and(eq(minutes.id, row.id), eq(minutes.workspaceId, ask.workspaceId)));
  await event(tx, actor, row, 'minutes.submitted', { title: meeting.title });
  return { meetingId: row.meetingId, documentId: row.documentId, seq: null };
}

/** When a meeting starts, for "a later meeting". */
async function startsAt(tx: Tx, workspaceId: string, meetingId: string): Promise<Date> {
  const [row] = await tx
    .select({ startsAt: meetings.startsAt })
    .from(meetings)
    .where(and(eq(meetings.id, meetingId), eq(meetings.workspaceId, workspaceId)));
  if (!row) throw ApiError.notFound('Meeting not found');
  return row.startsAt;
}

/**
 * Whether a motion about minutes may be moved at `meetingId`: at a later
 * meeting than theirs, approving minutes submitted or correcting minutes
 * approved (with words that differ), and while no other motion on them is
 * open. The minutes are held for update until the motion is in.
 */
export async function assertMinutesMotion(
  tx: Tx,
  workspaceId: string,
  meetingId: string,
  about: { id: string; action: MinutesAction; text?: string },
): Promise<void> {
  const row = await minutesIn(tx, workspaceId, about.id, { lock: true });
  const [theirs, here] = await Promise.all([
    startsAt(tx, workspaceId, row.meetingId),
    startsAt(tx, workspaceId, meetingId),
  ]);
  if (here.getTime() <= theirs.getTime()) {
    throw ApiError.conflict(
      'Minutes are approved or corrected at a later meeting than the one they record',
      'not_a_later_meeting',
    );
  }
  if (about.action === 'approve' && row.state !== 'submitted') {
    throw ApiError.conflict(
      'These minutes are not submitted for approval',
      'minutes_not_submitted',
    );
  }
  if (about.action === 'correct' && row.state !== 'approved') {
    throw ApiError.conflict('Only approved minutes are corrected', 'minutes_not_approved');
  }
  const [open] = await tx
    .select({ id: motions.id })
    .from(motions)
    .where(
      and(
        eq(motions.workspaceId, workspaceId),
        eq(motions.minutesId, row.id),
        notInArray(motions.state, [...MOTION_CLOSED_STATES]),
      ),
    )
    .limit(1);
  if (open) {
    throw ApiError.conflict('A motion on these minutes is open already', 'minutes_motion_open');
  }
  if (about.action === 'correct' && about.text === (await approvedText(tx, workspaceId, row.id))) {
    throw ApiError.badRequest('The correction reads as the minutes do now', 'nothing_corrected');
  }
}

/**
 * Write `text` over the document's words as one stored edit, past the
 * lock: inside this transaction the minutes are moved out of 'approved'
 * for the write and back by the caller, so the database's trigger lets
 * this one edit through and every other writer still waits, then sees
 * them approved. Returns the edit's sequence number.
 */
async function writeOver(tx: Tx, row: MinutesRow, text: string): Promise<number> {
  await tx
    .update(minutes)
    .set({ state: 'submitted' })
    .where(and(eq(minutes.id, row.id), eq(minutes.workspaceId, row.workspaceId)));
  const doc = await loadDocument(tx, row.documentId);
  const before = Y.encodeStateVector(doc);
  const content = doc.getText('content');
  doc.transact(() => {
    content.delete(0, content.length);
    content.insert(0, text);
  });
  const seq = await appendUpdate(tx, row.documentId, Y.encodeStateAsUpdate(doc, before));
  await tx
    .update(documents)
    .set({ searchText: text, updatedAt: new Date() })
    .where(and(eq(documents.id, row.documentId), eq(documents.workspaceId, row.workspaceId)));
  return seq;
}

/**
 * An adopted motion about minutes takes effect: approving them fixes the
 * document's text as it stands; correcting them writes the motion's text
 * into the document. Either way the text is hashed, signed and kept as
 * the next version, the versions before it untouched, and the document
 * stays (or becomes) read only.
 */
export async function settleMinutes(
  tx: Tx,
  actor: Actor,
  ask: { workspaceId: string; motion: MotionRow; meeting: MeetingRow; keys: ProofKeys },
): Promise<MinutesChanged> {
  const { workspaceId, motion } = ask;
  const row = await minutesIn(tx, workspaceId, motion.minutesId!, { lock: true });
  const correcting = motion.minutesAction === 'correct';
  if (!correcting && row.state !== 'submitted') {
    throw ApiError.conflict(
      'These minutes are not submitted for approval',
      'minutes_not_submitted',
    );
  }
  if (correcting && row.state !== 'approved') {
    throw ApiError.conflict('Only approved minutes are corrected', 'minutes_not_approved');
  }
  const seq = correcting ? await writeOver(tx, row, motion.minutesText!) : null;
  // What the document holds now, read inside the lock: what the meeting approved.
  const text = correcting
    ? motion.minutesText!
    : (await loadDocument(tx, row.documentId)).getText('content').toString();
  const version = row.version + 1;
  const approvedAt = new Date();
  const contentHash = minutesContentHash(text);
  const signed = signMinutes(ask.keys, {
    minutesId: row.id,
    version,
    contentHash,
    approvedAt: approvedAt.toISOString(),
  });
  const sealed = { signature: signed?.signature ?? null, keyId: signed?.keyId ?? null };
  await tx.insert(minutesVersions).values({
    workspaceId,
    minutesId: row.id,
    version,
    text,
    contentHash,
    ...sealed,
    motionId: motion.id,
    approvedAt,
  });
  await tx
    .update(minutes)
    .set({
      state: 'approved',
      approvedByMotionId: motion.id,
      approvedAt,
      version,
      contentHash,
      ...sealed,
      updatedAt: approvedAt,
    })
    .where(and(eq(minutes.id, row.id), eq(minutes.workspaceId, workspaceId)));
  await event(tx, actor, row, correcting ? 'minutes.corrected' : 'minutes.approved', {
    title: await meetingTitle(tx, workspaceId, row.meetingId),
    at: ask.meeting.title,
    motionId: motion.id,
    version,
    contentHash,
    keyId: sealed.keyId,
  });
  return { meetingId: row.meetingId, documentId: row.documentId, seq };
}

async function meetingTitle(tx: Tx, workspaceId: string, meetingId: string) {
  const [row] = await tx
    .select({ title: meetings.title })
    .from(meetings)
    .where(and(eq(meetings.id, meetingId), eq(meetings.workspaceId, workspaceId)));
  return row?.title ?? '';
}
