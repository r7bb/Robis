import {
  boardVisibleTo,
  documentConfirmPeople,
  documentConfirmRounds,
  documents,
  documentText,
  documentVisibleTo,
  type Executor,
  loadDocument,
  loadDocuments,
  memberNow,
  users,
  workspaceMembers,
} from '@robis/database';
import { confirmProgress, isUuid, versionLabel } from '@robis/shared';
import { and, asc, desc, eq, isNull, ne, type SQL, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { textHash } from './version.ts';

/**
 * Reading read and confirm rounds. A round counts and shows only the
 * people asked who are in the workspace today (`memberNow`) and may still
 * open the document (a private board's document, only its people): anyone
 * else asked drops out of the count rather than standing as not confirmed.
 */

export type ConfirmDocument = {
  id: string;
  workspaceId: string;
  title: string;
  draft: boolean;
  projectId: string | null;
};

export type RoundRow = typeof documentConfirmRounds.$inferSelect;

const documentNotFound = () => ApiError.notFound('Document not found');

/** The document in the workspace, as the viewer may open it, or a 404. Locked for update when asked. */
export async function confirmDocument(
  db: Executor,
  at: { workspaceId: string; documentId: string; viewerId: string },
  { lock = false }: { lock?: boolean } = {},
): Promise<ConfirmDocument> {
  if (!isUuid(at.documentId)) throw documentNotFound();
  const query = db
    .select({
      id: documents.id,
      workspaceId: documents.workspaceId,
      title: documents.title,
      draft: documents.draft,
      projectId: documents.projectId,
    })
    .from(documents)
    .where(
      and(
        eq(documents.id, at.documentId),
        eq(documents.workspaceId, at.workspaceId),
        documentVisibleTo(at.viewerId),
      ),
    );
  const [document] = lock ? await query.for('update') : await query;
  if (!document) throw documentNotFound();
  return document;
}

/** The hash of the document's words as a reader is given them now. */
export async function currentVersion(db: Executor, documentId: string): Promise<string> {
  return textHash(documentText(await loadDocument(db, documentId)));
}

/** `currentVersion` for several documents at once, by id, in two queries whatever their number. */
export async function currentVersions(
  db: Executor,
  documentIds: readonly string[],
): Promise<Map<string, string>> {
  const docs = await loadDocuments(db, documentIds);
  return new Map([...docs].map(([id, doc]) => [id, textHash(documentText(doc))]));
}

/** The open round, or else the latest closed one; null when nobody was ever asked. */
export async function latestRound(
  db: Executor,
  workspaceId: string,
  documentId: string,
): Promise<RoundRow | null> {
  const [row] = await db
    .select()
    .from(documentConfirmRounds)
    .where(
      and(
        eq(documentConfirmRounds.workspaceId, workspaceId),
        eq(documentConfirmRounds.documentId, documentId),
      ),
    )
    .orderBy(
      desc(sql`${documentConfirmRounds.closedAt} is null`),
      desc(documentConfirmRounds.createdAt),
    )
    .limit(1);
  return row ?? null;
}

/** The open round, or null. */
export async function openRound(
  db: Executor,
  workspaceId: string,
  documentId: string,
): Promise<RoundRow | null> {
  const round = await latestRound(db, workspaceId, documentId);
  return round && round.closedAt === null ? round : null;
}

/**
 * True for a person (a column or an id) who may open a document kept on
 * the board `projectId`: anyone for a document on no board or a public
 * one, only its people for a private one.
 */
export function mayOpen(person: SQL, projectId: string | null): SQL {
  return boardVisibleTo(person, sql`${projectId}::uuid`);
}

/** The people column, named in full, so a subquery never reads it as one of its own. */
const PERSON = sql.raw('"document_confirm_people"."user_id"');

/** The people a round counts, by name: in the workspace today and still able to open it. */
export async function countedPeople(db: Executor, round: RoundRow, projectId: string | null) {
  return db
    .select({
      userId: documentConfirmPeople.userId,
      name: users.name,
      username: users.username,
      confirmedAt: documentConfirmPeople.confirmedAt,
      confirmedHash: documentConfirmPeople.confirmedHash,
    })
    .from(documentConfirmPeople)
    .innerJoin(users, eq(users.id, documentConfirmPeople.userId))
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, documentConfirmPeople.workspaceId),
        eq(workspaceMembers.userId, documentConfirmPeople.userId),
        memberNow(),
      ),
    )
    .where(
      and(
        eq(documentConfirmPeople.workspaceId, round.workspaceId),
        eq(documentConfirmPeople.roundId, round.id),
        ne(users.kind, 'agent'),
        mayOpen(PERSON, projectId),
      ),
    )
    .orderBy(asc(users.name), asc(users.username));
}

export type CountedPerson = Awaited<ReturnType<typeof countedPeople>>[number];

/** The viewer's own place in a round: asked or not, and when they confirmed. */
async function myPlace(db: Executor, round: RoundRow, viewerId: string) {
  const [row] = await db
    .select({ confirmedAt: documentConfirmPeople.confirmedAt })
    .from(documentConfirmPeople)
    .where(
      and(
        eq(documentConfirmPeople.workspaceId, round.workspaceId),
        eq(documentConfirmPeople.roundId, round.id),
        eq(documentConfirmPeople.userId, viewerId),
      ),
    );
  return { asked: row !== undefined, confirmedAt: row?.confirmedAt ?? null };
}

async function askerName(db: Executor, round: RoundRow): Promise<string | null> {
  if (!round.askedBy) return null;
  const [row] = await db
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, round.askedBy));
  return row?.name ?? null;
}

/** What only a manager reads: who was asked and has confirmed, and whether the text moved on. */
async function managerPart(db: Executor, round: RoundRow, document: ConfirmDocument) {
  const people = await countedPeople(db, round, document.projectId);
  const changed =
    round.closedAt === null && (await currentVersion(db, document.id)) !== round.contentHash;
  return {
    people: people.map((person) => ({
      userId: person.userId,
      name: person.name,
      username: person.username,
      confirmedAt: person.confirmedAt,
      version: person.confirmedHash === null ? null : versionLabel(person.confirmedHash),
      forAskedText: person.confirmedHash === round.contentHash,
    })),
    progress: (({ confirmed, total }) => ({ confirmed, total }))(confirmProgress(people)),
    changed,
    lastRemindedAt: round.lastRemindedAt,
  };
}

const VIEWER_PART = { people: null, progress: null, changed: false, lastRemindedAt: null };

/** A document's round as the viewer reads it, and whether they may manage it. */
export async function roundView(
  db: Executor,
  document: ConfirmDocument,
  viewer: { id: string; workspaceId: string; canManage: boolean },
) {
  const round = await latestRound(db, viewer.workspaceId, document.id);
  if (!round) return { round: null, canManage: viewer.canManage };
  const [me, askedByName, managed] = await Promise.all([
    myPlace(db, round, viewer.id),
    askerName(db, round),
    viewer.canManage ? managerPart(db, round, document) : VIEWER_PART,
  ]);
  return {
    round: {
      id: round.id,
      askedByName,
      everyone: round.everyone,
      dueOn: round.dueOn,
      createdAt: round.createdAt,
      closedAt: round.closedAt,
      version: versionLabel(round.contentHash),
      me,
      ...managed,
    },
    canManage: viewer.canManage,
  };
}

/** Of a round's people, those still counted and not yet confirmed. */
export const waiting = (people: readonly CountedPerson[]) =>
  people.filter((person) => person.confirmedAt === null);

/** A people row not yet confirmed, for a conditional update. */
export const notYetConfirmed = () => isNull(documentConfirmPeople.confirmedAt);
