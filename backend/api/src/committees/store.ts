import {
  committeeMembers,
  committees,
  documents,
  documentVisibleTo,
  type Executor,
  memberNow,
  users,
  workspaceMembers,
} from '@robis/database';
import { isUuid, sitsOn, termsReviewIsDue } from '@robis/shared';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { meetingsOfCommittees } from '../meetings/committee.ts';
import { onRoster } from '../organization/roster.ts';

/**
 * Reading the register of board committees (organization mode). Every
 * member reads all of it. A chair or member is shown only while they are
 * on the roster here today; a terms-of-reference document only while the
 * reader may open it. Each committee's next meeting and how many it has
 * held are read only for a reader who may read meetings. Every query is
 * held to the workspace.
 */

export type CommitteeRow = typeof committees.$inferSelect;

type Person = { userId: string; name: string };

/** Who reads, on which day, and whether they may read meetings. */
type Reader = { viewerId: string; today: string; seesMeetings: boolean };

/** Everyone on the roster today among `userIds`, by name, with their names. */
async function onRosterAmong(db: Executor, workspaceId: string, userIds: readonly string[]) {
  if (userIds.length === 0) return new Map<string, Person>();
  const rows = await db
    .select({ userId: workspaceMembers.userId, name: users.name })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(onRoster(workspaceId), memberNow(), inArray(workspaceMembers.userId, userIds)));
  return new Map(rows.map((row) => [row.userId, row]));
}

/** Each committee's members, by committee, in the order they were added. */
async function membersOf(db: Executor, workspaceId: string, committeeIds: readonly string[]) {
  const byCommittee = new Map<string, string[]>();
  if (committeeIds.length === 0) return byCommittee;
  const rows = await db
    .select({ committeeId: committeeMembers.committeeId, userId: committeeMembers.userId })
    .from(committeeMembers)
    .where(
      and(
        eq(committeeMembers.workspaceId, workspaceId),
        inArray(committeeMembers.committeeId, committeeIds),
      ),
    )
    .orderBy(asc(committeeMembers.createdAt), asc(committeeMembers.userId));
  for (const row of rows) {
    byCommittee.set(row.committeeId, [...(byCommittee.get(row.committeeId) ?? []), row.userId]);
  }
  return byCommittee;
}

/** The documents among `ids` the viewer may open, by id, with their titles. */
async function documentsShown(
  db: Executor,
  workspaceId: string,
  viewerId: string,
  ids: readonly string[],
) {
  if (ids.length === 0) return new Map<string, { id: string; title: string }>();
  const rows = await db
    .select({ id: documents.id, title: documents.title })
    .from(documents)
    .where(
      and(
        eq(documents.workspaceId, workspaceId),
        inArray(documents.id, ids),
        documentVisibleTo(viewerId),
      ),
    );
  return new Map(rows.map((row) => [row.id, row]));
}

const byName = (a: Person, b: Person) =>
  a.name.localeCompare(b.name, 'en') || a.userId.localeCompare(b.userId);

/** The views of `rows` for `viewerId` on `today`. */
async function viewsOf(
  db: Executor,
  workspaceId: string,
  rows: readonly CommitteeRow[],
  ctx: Reader,
) {
  const ids = rows.map((row) => row.id);
  const [members, meetingsOf] = await Promise.all([
    membersOf(db, workspaceId, ids),
    meetingsOfCommittees(db, workspaceId, ids, {
      seesMeetings: ctx.seesMeetings,
      now: new Date(),
    }),
  ]);
  const people = await onRosterAmong(db, workspaceId, [
    ...new Set([
      ...rows.flatMap((row) => (row.chairId ? [row.chairId] : [])),
      ...[...members.values()].flat(),
    ]),
  ]);
  const docs = await documentsShown(db, workspaceId, ctx.viewerId, [
    ...new Set(rows.flatMap((row) => (row.termsDocumentId ? [row.termsDocumentId] : []))),
  ]);
  return rows.map((row) => {
    const chair = (row.chairId && people.get(row.chairId)) || null;
    const seated = (members.get(row.id) ?? []).flatMap((userId) => {
      const person = people.get(userId);
      return person ? [person] : [];
    });
    const view = {
      id: row.id,
      name: row.name,
      purpose: row.purpose,
      chair,
      members: [...seated].sort(byName),
      termsDocument: (row.termsDocumentId && docs.get(row.termsDocumentId)) || null,
      termsReviewOn: row.termsReviewOn,
      reviewDue: termsReviewIsDue(row.termsReviewOn, ctx.today),
      ...meetingsOf(row.id),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
    return { ...view, mine: sitsOn(view, ctx.viewerId) };
  });
}

export type CommitteeView = Awaited<ReturnType<typeof viewsOf>>[number];

/** The register, in the order the committees were added. */
export async function registerOf(
  db: Executor,
  workspaceId: string,
  ctx: Reader,
): Promise<CommitteeView[]> {
  const rows = await db
    .select()
    .from(committees)
    .where(eq(committees.workspaceId, workspaceId))
    .orderBy(asc(committees.createdAt), asc(committees.id));
  return viewsOf(db, workspaceId, rows, ctx);
}

const notFound = () => ApiError.notFound('Committee not found');

/** This workspace's committee, or a 404; locked for a change when asked. */
export async function committeeIn(
  db: Executor,
  workspaceId: string,
  committeeId: string,
  { lock = false }: { lock?: boolean } = {},
): Promise<CommitteeRow> {
  if (!isUuid(committeeId)) throw notFound();
  const query = db
    .select()
    .from(committees)
    .where(and(eq(committees.id, committeeId), eq(committees.workspaceId, workspaceId)));
  const [row] = lock ? await query.for('update') : await query;
  if (!row) throw notFound();
  return row;
}

/** One committee of the workspace as the API sends it to `viewerId`, or a 404. */
export async function committeeView(
  db: Executor,
  workspaceId: string,
  committeeId: string,
  ctx: Reader,
): Promise<CommitteeView> {
  const row = await committeeIn(db, workspaceId, committeeId);
  const [view] = await viewsOf(db, workspaceId, [row], ctx);
  if (!view) throw notFound();
  return view;
}
