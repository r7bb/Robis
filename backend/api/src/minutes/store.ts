import {
  documents,
  documentText,
  type Executor,
  loadDocument,
  meetings,
  minutes,
  minutesVersions,
  motions,
  users,
} from '@robis/database';
import {
  isUuid,
  MINUTES_LOCKED_CODE,
  MINUTES_SUBMITTED_CODE,
  type MinutesState,
  type MinutesView,
} from '@robis/shared';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import type { ProofKeys } from '../proofs/signing.ts';
import { minutesContentHash, minutesSignatureCheck } from './sign.ts';

/**
 * Minutes read for the API (O5): one set by id or by meeting, as the page
 * shows it, with every approved version and the check run again; the
 * workspace's list; and the lock every write to a document asks about.
 * Every query is held to the workspace.
 */

export type MinutesRow = typeof minutes.$inferSelect;
type VersionRow = typeof minutesVersions.$inferSelect;

/** This workspace's minutes, or a 404 for any other; locked for update when asked. */
export async function minutesIn(
  db: Executor,
  workspaceId: string,
  minutesId: string,
  { lock = false }: { lock?: boolean } = {},
): Promise<MinutesRow> {
  if (!isUuid(minutesId)) throw ApiError.notFound('Minutes not found');
  const query = db
    .select()
    .from(minutes)
    .where(and(eq(minutes.id, minutesId), eq(minutes.workspaceId, workspaceId)));
  const [row] = lock ? await query.for('update') : await query;
  if (!row) throw ApiError.notFound('Minutes not found');
  return row;
}

/** A meeting's minutes, if drafted. */
export async function minutesOfMeeting(
  db: Executor,
  workspaceId: string,
  meetingId: string,
): Promise<MinutesRow | null> {
  const [row] = await db
    .select()
    .from(minutes)
    .where(and(eq(minutes.meetingId, meetingId), eq(minutes.workspaceId, workspaceId)));
  return row ?? null;
}

/** The minutes a document holds, if any. */
export async function minutesOfDocument(
  db: Executor,
  workspaceId: string,
  documentId: string,
): Promise<{ id: string; meetingId: string; state: MinutesState } | null> {
  const [row] = await db
    .select({ id: minutes.id, meetingId: minutes.meetingId, state: minutes.state })
    .from(minutes)
    .where(and(eq(minutes.documentId, documentId), eq(minutes.workspaceId, workspaceId)));
  return row ?? null;
}

/** The answer to a write refused because minutes are read only. */
export function minutesReadOnlyError(state: 'submitted' | 'approved'): ApiError {
  return state === 'approved'
    ? ApiError.conflict(
        'These minutes are approved and read only: a correcting motion at a meeting changes them',
        MINUTES_LOCKED_CODE,
      )
    : ApiError.conflict(
        'These minutes are submitted for approval and read only: the chair may take them back to draft',
        MINUTES_SUBMITTED_CODE,
      );
}

/**
 * Refuse a write to a document that is minutes: submitted and approved
 * minutes are read only (409 minutes_submitted, minutes_approved), and
 * minutes of any state stay where Robis put them when `staysPut` (a
 * move), so they never end up on a board whose deletion would take them.
 * Read shared, inside the writer's transaction and before it takes the
 * document's row (minutes first, then the document, everywhere), so an
 * approval in progress is waited for and then seen. Returns the minutes
 * the document holds, if any, as they stand.
 */
export async function assertMinutesAllow(
  tx: Executor,
  workspaceId: string,
  documentId: string,
  { staysPut = false }: { staysPut?: boolean } = {},
): Promise<{ id: string; state: MinutesState } | null> {
  const [row] = await tx
    .select({ id: minutes.id, state: minutes.state })
    .from(minutes)
    .where(and(eq(minutes.documentId, documentId), eq(minutes.workspaceId, workspaceId)))
    .for('share');
  if (!row) return null;
  if (row.state === 'approved' || row.state === 'submitted') throw minutesReadOnlyError(row.state);
  if (staysPut) {
    throw ApiError.conflict('Minutes stay where Robis put them', 'minutes_stay_put');
  }
  return row;
}

/** The motions that approved versions, with the meetings they were adopted at. */
async function approvingMotions(db: Executor, workspaceId: string, ids: string[]) {
  if (ids.length === 0) return new Map<string, { meetingId: string; meetingTitle: string }>();
  const rows = await db
    .select({ id: motions.id, meetingId: meetings.id, meetingTitle: meetings.title })
    .from(motions)
    .innerJoin(
      meetings,
      and(eq(meetings.id, motions.meetingId), eq(meetings.workspaceId, workspaceId)),
    )
    .where(and(eq(motions.workspaceId, workspaceId), inArray(motions.id, ids)));
  return new Map(rows.map(({ id, ...meeting }) => [id, meeting]));
}

/**
 * Check approved minutes again: the latest version's text, the document's
 * words now and the hash kept must all agree, and the signature must hold
 * for that hash. The row's own hash is not trusted alone: each copy is
 * hashed again from its words. A signature that does not check says why:
 * a key this server does not know, a key retired before them, or a
 * signature that does not hold.
 */
async function checkOf(
  db: Executor,
  row: MinutesRow,
  latest: VersionRow | undefined,
  keys: ProofKeys,
): Promise<MinutesView['check']> {
  if (row.state !== 'approved' || !row.contentHash || !row.approvedAt) return null;
  if (!latest || latest.version !== row.version) return { result: 'changed' };
  const words = documentText(await loadDocument(db, row.documentId));
  const agree =
    minutesContentHash(latest.text) === row.contentHash &&
    latest.contentHash === row.contentHash &&
    minutesContentHash(words) === row.contentHash;
  if (!agree) return { result: 'changed' };
  if (!row.signature || !row.keyId) return { result: 'unsigned' };
  const checked = minutesSignatureCheck(
    keys,
    {
      minutesId: row.id,
      version: row.version,
      contentHash: row.contentHash,
      approvedAt: row.approvedAt.toISOString(),
    },
    { signature: row.signature, keyId: row.keyId },
  );
  return { result: checked.ok ? 'intact' : checked.reason };
}

/**
 * The check of approved minutes, run again against their standing
 * version: for a page that shows one set at a time, such as the public
 * record's Verify. Null for minutes not approved.
 */
export async function checkApprovedMinutes(
  db: Executor,
  workspaceId: string,
  row: MinutesRow,
  keys: ProofKeys,
): Promise<MinutesView['check']> {
  const [latest] = await db
    .select()
    .from(minutesVersions)
    .where(and(eq(minutesVersions.minutesId, row.id), eq(minutesVersions.workspaceId, workspaceId)))
    .orderBy(desc(minutesVersions.version))
    .limit(1);
  return checkOf(db, row, latest, keys);
}

/** Minutes as the page shows them. */
export async function minutesView(
  db: Executor,
  workspaceId: string,
  row: MinutesRow,
  keys: ProofKeys,
): Promise<MinutesView> {
  const [[document], [drafter], versions] = await Promise.all([
    db
      .select({ id: documents.id, title: documents.title })
      .from(documents)
      .where(and(eq(documents.id, row.documentId), eq(documents.workspaceId, workspaceId))),
    row.draftedBy
      ? db.select({ name: users.name }).from(users).where(eq(users.id, row.draftedBy))
      : Promise.resolve([]),
    db
      .select()
      .from(minutesVersions)
      .where(
        and(eq(minutesVersions.minutesId, row.id), eq(minutesVersions.workspaceId, workspaceId)),
      )
      .orderBy(desc(minutesVersions.version)),
  ]);
  const motionIds = [
    ...new Set(
      [row.approvedByMotionId, ...versions.map((one) => one.motionId)].filter(
        (id): id is string => id !== null,
      ),
    ),
  ];
  const by = await approvingMotions(db, workspaceId, motionIds);
  const approvedBy = (motionId: string | null) => {
    const found = motionId ? by.get(motionId) : undefined;
    return motionId && found ? { motionId, ...found } : null;
  };
  return {
    id: row.id,
    meetingId: row.meetingId,
    state: row.state,
    version: row.version,
    document: document ?? { id: row.documentId, title: '' },
    draftedBy: drafter?.name ?? null,
    submittedAt: row.submittedAt,
    submittedHash: row.submittedHash,
    approvedAt: row.approvedAt,
    approvedBy: approvedBy(row.approvedByMotionId),
    contentHash: row.contentHash,
    keyId: row.keyId,
    check: await checkOf(db, row, versions[0], keys),
    versions: versions.map((one) => ({
      version: one.version,
      approvedAt: one.approvedAt,
      contentHash: one.contentHash,
      signed: one.signature !== null,
      approvedBy: approvedBy(one.motionId),
    })),
  };
}

/** The most minutes the list shows. */
const LISTED = 100;

/** The workspace's minutes, newest meeting first. */
export async function minutesList(db: Executor, workspaceId: string) {
  return db
    .select({
      id: minutes.id,
      meetingId: minutes.meetingId,
      meetingTitle: meetings.title,
      meetingStartsAt: meetings.startsAt,
      documentId: minutes.documentId,
      state: minutes.state,
      version: minutes.version,
      approvedAt: minutes.approvedAt,
    })
    .from(minutes)
    .innerJoin(
      meetings,
      and(eq(meetings.id, minutes.meetingId), eq(meetings.workspaceId, workspaceId)),
    )
    .where(eq(minutes.workspaceId, workspaceId))
    .orderBy(desc(meetings.startsAt), desc(minutes.id))
    .limit(LISTED);
}

/** The newest approved version's text. */
export async function approvedText(
  db: Executor,
  workspaceId: string,
  minutesId: string,
): Promise<string | null> {
  const [row] = await db
    .select({ text: minutesVersions.text })
    .from(minutesVersions)
    .where(
      and(eq(minutesVersions.minutesId, minutesId), eq(minutesVersions.workspaceId, workspaceId)),
    )
    .orderBy(desc(minutesVersions.version))
    .limit(1);
  return row?.text ?? null;
}
