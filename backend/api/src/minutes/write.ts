import {
  type AuditActor,
  documents,
  documentText,
  loadDocument,
  meetings,
  minutes,
  minutesVersions,
  motions,
  recordAudit,
  settlingMinutes,
  type Tx,
  writeDocumentText,
} from '@robis/database';
import {
  draftMinutes as draftText,
  type Locale,
  type MinutesAction,
  MOTION_CLOSED_STATES,
  minutesMotionText,
  minutesTitle,
} from '@robis/shared';
import { and, eq, notInArray } from 'drizzle-orm';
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
 * audit event. The chair drafts and submits (which hashes the text and
 * freezes it) or takes them back to draft; a motion at a later meeting,
 * adopted, approves or corrects them, which is the only way their words
 * change once approved: the correction is written into the document past
 * the lock, inside the transaction that holds the minutes, and becomes
 * the next signed version beside the ones before it.
 *
 * Locks are taken minutes first, then the document, as every other write
 * to a minutes document takes them.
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

const canceled = () => ApiError.conflict('That meeting was cancelled', 'meeting_canceled');

const motionOpen = () =>
  ApiError.conflict('A motion on these minutes is open already', 'minutes_motion_open');

/** Whether any motion on these minutes is still open. */
async function openMotionOn(tx: Tx, workspaceId: string, minutesId: string): Promise<boolean> {
  const [open] = await tx
    .select({ id: motions.id })
    .from(motions)
    .where(
      and(
        eq(motions.workspaceId, workspaceId),
        eq(motions.minutesId, minutesId),
        notInArray(motions.state, [...MOTION_CLOSED_STATES]),
      ),
    )
    .limit(1);
  return open !== undefined;
}

/**
 * A document's words, read with its row held (`no key update`, as
 * compaction and a restore hold it): what is hashed is what is stored.
 */
async function heldText(tx: Tx, documentId: string): Promise<string> {
  await tx
    .select({ id: documents.id })
    .from(documents)
    .where(eq(documents.id, documentId))
    .for('no key update');
  return documentText(await loadDocument(tx, documentId));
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
  if (meeting.canceledAt) throw canceled();
  if (await minutesOfMeeting(tx, workspaceId, meeting.id)) {
    throw ApiError.conflict('This meeting’s minutes are drafted already', 'minutes_exist');
  }
  // A vote under way has no result yet to write down.
  const [voting] = await tx
    .select({ id: motions.id })
    .from(motions)
    .where(
      and(
        eq(motions.workspaceId, workspaceId),
        eq(motions.meetingId, meeting.id),
        eq(motions.state, 'voting'),
      ),
    )
    .limit(1);
  if (voting) {
    throw ApiError.conflict(
      'A vote is under way: draft the minutes once it is closed',
      'motion_voting',
    );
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

/**
 * Submit drafted minutes for approval at a later meeting: the chair's.
 * The text as stored is hashed and kept, and from here the document is
 * read only, so the motion approves exactly what was submitted.
 */
export async function submitMinutes(
  tx: Tx,
  actor: Actor,
  ask: { workspaceId: string; viewer: Viewer; minutesId: string },
): Promise<MinutesChanged> {
  const row = await minutesIn(tx, ask.workspaceId, ask.minutesId, { lock: true });
  const meeting = await meetingIn(tx, ask.workspaceId, row.meetingId);
  assertChair(meeting, ask.viewer);
  if (meeting.canceledAt) throw canceled();
  if (row.state !== 'draft') {
    throw ApiError.conflict('These minutes were submitted already', 'minutes_not_draft');
  }
  const submittedHash = minutesContentHash(await heldText(tx, row.documentId));
  const now = new Date();
  await tx
    .update(minutes)
    .set({ state: 'submitted', submittedAt: now, submittedHash, updatedAt: now })
    .where(and(eq(minutes.id, row.id), eq(minutes.workspaceId, ask.workspaceId)));
  await event(tx, actor, row, 'minutes.submitted', { title: meeting.title, submittedHash });
  return { meetingId: row.meetingId, documentId: row.documentId, seq: null };
}

/**
 * Take submitted minutes back to draft, to edit them again: the chair's,
 * and not while a motion on them is open (withdraw or settle it first).
 */
export async function withdrawMinutes(
  tx: Tx,
  actor: Actor,
  ask: { workspaceId: string; viewer: Viewer; minutesId: string },
): Promise<MinutesChanged> {
  const row = await minutesIn(tx, ask.workspaceId, ask.minutesId, { lock: true });
  const meeting = await meetingIn(tx, ask.workspaceId, row.meetingId);
  assertChair(meeting, ask.viewer);
  if (row.state !== 'submitted') {
    throw ApiError.conflict(
      'Only minutes submitted for approval go back to draft',
      'minutes_not_submitted',
    );
  }
  if (await openMotionOn(tx, ask.workspaceId, row.id)) throw motionOpen();
  await tx
    .update(minutes)
    .set({ state: 'draft', submittedAt: null, submittedHash: null, updatedAt: new Date() })
    .where(and(eq(minutes.id, row.id), eq(minutes.workspaceId, ask.workspaceId)));
  await event(tx, actor, row, 'minutes.withdrawn', { title: meeting.title });
  return { meetingId: row.meetingId, documentId: row.documentId, seq: null };
}

/** A meeting's start and title, for "a later meeting" and the motion's words. */
async function meetingAt(tx: Tx, workspaceId: string, meetingId: string) {
  const [row] = await tx
    .select({ startsAt: meetings.startsAt, title: meetings.title })
    .from(meetings)
    .where(and(eq(meetings.id, meetingId), eq(meetings.workspaceId, workspaceId)));
  if (!row) throw ApiError.notFound('Meeting not found');
  return row;
}

/** Refuse unless `meetingId` starts after the meeting the minutes record. */
async function assertLaterMeeting(tx: Tx, row: MinutesRow, meetingId: string) {
  const [theirs, here] = await Promise.all([
    meetingAt(tx, row.workspaceId, row.meetingId),
    meetingAt(tx, row.workspaceId, meetingId),
  ]);
  if (here.startsAt.getTime() <= theirs.startsAt.getTime()) {
    throw ApiError.conflict(
      'Minutes are approved or corrected at a later meeting than the one they record',
      'not_a_later_meeting',
    );
  }
  return theirs;
}

/** What a motion about minutes is moved with: its words, which Robis writes, and the hash it names. */
export type MinutesMotionWords = { text: string; textHash: string };

/**
 * Whether a motion about minutes may be moved at `meetingId`: at a later
 * meeting than theirs, approving minutes submitted or correcting minutes
 * approved (with words that differ), and while no other motion on them is
 * open. The minutes are held for update until the motion is in. Returns
 * the motion's words, in the mover's language, and the hash of the text
 * it would approve: the submitted text's, or the correction's.
 */
export async function assertMinutesMotion(
  tx: Tx,
  workspaceId: string,
  meetingId: string,
  about: { id: string; action: MinutesAction; text?: string },
  locale: Locale,
): Promise<MinutesMotionWords> {
  const row = await minutesIn(tx, workspaceId, about.id, { lock: true });
  const theirs = await assertLaterMeeting(tx, row, meetingId);
  if (about.action === 'approve' && (row.state !== 'submitted' || !row.submittedHash)) {
    throw ApiError.conflict(
      'These minutes are not submitted for approval',
      'minutes_not_submitted',
    );
  }
  if (about.action === 'correct' && row.state !== 'approved') {
    throw ApiError.conflict('Only approved minutes are corrected', 'minutes_not_approved');
  }
  if (await openMotionOn(tx, workspaceId, row.id)) throw motionOpen();
  if (about.action === 'correct' && about.text === (await approvedText(tx, workspaceId, row.id))) {
    throw ApiError.badRequest('The correction reads as the minutes do now', 'nothing_corrected');
  }
  const textHash =
    about.action === 'correct' ? minutesContentHash(about.text ?? '') : row.submittedHash!;
  return { text: minutesMotionText(about.action, theirs.title, textHash, locale), textHash };
}

const changedSince = () =>
  ApiError.conflict(
    'The minutes no longer read as the motion named: withdraw it or void the vote',
    'minutes_changed',
  );

/**
 * The text an adopted motion makes the next approved version, checked
 * against the hash the motion named when it was moved: the submitted
 * text, still stored as submitted, for an approval; the correction, as
 * moved, for a correction, written into the document and read back.
 * Returns the text and the correction's stored edit.
 */
async function settledText(
  tx: Tx,
  row: MinutesRow,
  motion: MotionRow,
): Promise<{ text: string; seq: number | null }> {
  if (motion.minutesAction !== 'correct') {
    const text = await heldText(tx, row.documentId);
    const hash = minutesContentHash(text);
    if (hash !== row.submittedHash || hash !== motion.minutesTextHash) throw changedSince();
    return { text, seq: null };
  }
  const text = motion.minutesText ?? '';
  if (minutesContentHash(text) !== motion.minutesTextHash) throw changedSince();
  const seq = await writeDocumentText(tx, row.documentId, text, null);
  const stored = documentText(await loadDocument(tx, row.documentId));
  if (stored !== text) {
    throw new Error('The corrected minutes did not store as moved; nothing was changed');
  }
  return { text, seq };
}

/**
 * An adopted motion about minutes takes effect: approving them fixes the
 * submitted text; correcting them writes the motion's text into the
 * document. Either way the rules checked when it was moved are checked
 * again, the text is checked against the hash the motion named, hashed,
 * signed and kept as the next version, the versions before it untouched,
 * and the document stays read only.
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
  const theirs = await assertLaterMeeting(tx, row, motion.meetingId);
  // This transaction, and no other, writes these minutes past the lock.
  await settlingMinutes(tx, row.id);
  const { text, seq } = await settledText(tx, row, motion);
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
    title: theirs.title,
    at: ask.meeting.title,
    motionId: motion.id,
    version,
    contentHash,
    keyId: sealed.keyId,
  });
  return { meetingId: row.meetingId, documentId: row.documentId, seq };
}
