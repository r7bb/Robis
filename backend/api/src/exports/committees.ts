import {
  committeeMembers,
  committees,
  type Executor,
  memberNow,
  users,
  workspaceMembers,
} from '@robis/database';
import { and, asc, eq } from 'drizzle-orm';
import { onRoster } from '../organization/roster.ts';

/**
 * The register of board committees in a workspace export: each committee
 * in the order added (type committee), its chair named only while they are
 * on the roster today and its terms of reference only where the export
 * holds that document, then each place on a committee by person (type
 * member), only for people on the roster today. Someone who left is never
 * listed.
 */
export async function committeeRows(
  db: Executor,
  workspaceId: string,
  docIds: ReadonlySet<string>,
) {
  const [list, places, roster] = await Promise.all([
    db
      .select()
      .from(committees)
      .where(eq(committees.workspaceId, workspaceId))
      .orderBy(asc(committees.createdAt), asc(committees.id)),
    db
      .select({
        userId: committeeMembers.userId,
        name: users.name,
        committeeId: committeeMembers.committeeId,
        committee: committees.name,
      })
      .from(committeeMembers)
      .innerJoin(
        committees,
        and(
          eq(committees.id, committeeMembers.committeeId),
          eq(committees.workspaceId, committeeMembers.workspaceId),
        ),
      )
      .innerJoin(
        workspaceMembers,
        and(
          eq(workspaceMembers.workspaceId, committeeMembers.workspaceId),
          eq(workspaceMembers.userId, committeeMembers.userId),
        ),
      )
      .innerJoin(users, eq(users.id, committeeMembers.userId))
      .where(and(eq(committeeMembers.workspaceId, workspaceId), onRoster(workspaceId), memberNow()))
      .orderBy(asc(users.name), asc(committeeMembers.userId), asc(committees.createdAt)),
    db
      .select({ userId: workspaceMembers.userId, name: users.name })
      .from(workspaceMembers)
      .innerJoin(users, eq(users.id, workspaceMembers.userId))
      .where(and(onRoster(workspaceId), memberNow())),
  ]);
  const names = new Map(roster.map((person) => [person.userId, person.name]));
  return {
    'committees.jsonl': [
      ...list.map((row) => {
        const chairName = row.chairId ? (names.get(row.chairId) ?? null) : null;
        return {
          type: 'committee',
          id: row.id,
          name: row.name,
          purpose: row.purpose,
          chairId: chairName === null ? null : row.chairId,
          chairName,
          termsDocumentId:
            row.termsDocumentId && docIds.has(row.termsDocumentId) ? row.termsDocumentId : null,
          termsReviewOn: row.termsReviewOn,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
        };
      }),
      ...places.map((place) => ({ type: 'member', ...place })),
    ],
  };
}
