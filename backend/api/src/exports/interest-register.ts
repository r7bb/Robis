import {
  type Executor,
  memberInterestConfirmations,
  memberInterests,
  users,
} from '@robis/database';
import { asc, eq } from 'drizzle-orm';

/**
 * The register of interests in a workspace export: every entry with whose
 * it is (id and name), its kind, description and the day it began, and
 * when each person last confirmed their register, as every member reads
 * them in the app. Never the names to watch for: those are each person's
 * own, and leave only with their account copy.
 */
export async function interestRegisterRows(db: Executor, workspaceId: string) {
  const [entries, confirmations] = await Promise.all([
    db
      .select({
        id: memberInterests.id,
        userId: memberInterests.userId,
        name: users.name,
        kind: memberInterests.kind,
        description: memberInterests.description,
        since: memberInterests.since,
        createdAt: memberInterests.createdAt,
        updatedAt: memberInterests.updatedAt,
      })
      .from(memberInterests)
      .innerJoin(users, eq(users.id, memberInterests.userId))
      .where(eq(memberInterests.workspaceId, workspaceId))
      .orderBy(asc(memberInterests.userId), asc(memberInterests.createdAt)),
    db
      .select({
        userId: memberInterestConfirmations.userId,
        name: users.name,
        confirmedAt: memberInterestConfirmations.confirmedAt,
      })
      .from(memberInterestConfirmations)
      .innerJoin(users, eq(users.id, memberInterestConfirmations.userId))
      .where(eq(memberInterestConfirmations.workspaceId, workspaceId)),
  ]);
  return {
    'interest-register.jsonl': [
      ...entries.map((row) => ({ type: 'entry', ...row })),
      ...confirmations.map((row) => ({ type: 'confirmation', ...row })),
    ],
  };
}
