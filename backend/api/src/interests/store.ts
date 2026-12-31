import {
  type Executor,
  memberInterestConfirmations,
  memberInterests,
  memberNow,
  users,
  workspaceMembers,
} from '@robis/database';
import { isUuid } from '@robis/shared';
import { and, asc, eq } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { onRoster } from '../organization/roster.ts';

/**
 * The register of interests read for the API (organization mode). Only
 * people on the roster today are listed (members and up, people only, not
 * an observer, not someone who left): each with at least one entry or a
 * confirmation, and the reader always, by name. Every query is held to
 * the workspace.
 */

export type EntryRow = typeof memberInterests.$inferSelect;

/** An entry as the API shows it. */
export function entryView(row: EntryRow) {
  return {
    id: row.id,
    kind: row.kind,
    description: row.description,
    since: row.since,
    updatedAt: row.updatedAt,
  };
}

type EntryView = ReturnType<typeof entryView>;

export type PersonView = {
  userId: string;
  name: string;
  entries: EntryView[];
  confirmedAt: Date | null;
};

/** This workspace's entry, or a 404; locked for a change when asked. */
export async function entryIn(
  db: Executor,
  workspaceId: string,
  entryId: string,
  { lock = false }: { lock?: boolean } = {},
): Promise<EntryRow> {
  if (!isUuid(entryId)) throw ApiError.notFound('Entry not found');
  const query = db
    .select()
    .from(memberInterests)
    .where(and(eq(memberInterests.id, entryId), eq(memberInterests.workspaceId, workspaceId)));
  const [row] = lock ? await query.for('update') : await query;
  if (!row) throw ApiError.notFound('Entry not found');
  return row;
}

/** The workspace's roster today, joined from a table's (workspace, user) pair. */
const onRosterNow = (workspaceId: string) => and(onRoster(workspaceId), memberNow());

async function entriesOnRoster(db: Executor, workspaceId: string) {
  return db
    .select({ entry: memberInterests, name: users.name })
    .from(memberInterests)
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, memberInterests.workspaceId),
        eq(workspaceMembers.userId, memberInterests.userId),
      ),
    )
    .innerJoin(users, eq(users.id, memberInterests.userId))
    .where(and(eq(memberInterests.workspaceId, workspaceId), onRosterNow(workspaceId)))
    .orderBy(asc(memberInterests.createdAt), asc(memberInterests.id));
}

async function confirmationsOnRoster(db: Executor, workspaceId: string) {
  return db
    .select({
      userId: memberInterestConfirmations.userId,
      confirmedAt: memberInterestConfirmations.confirmedAt,
      name: users.name,
    })
    .from(memberInterestConfirmations)
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, memberInterestConfirmations.workspaceId),
        eq(workspaceMembers.userId, memberInterestConfirmations.userId),
      ),
    )
    .innerJoin(users, eq(users.id, memberInterestConfirmations.userId))
    .where(and(eq(memberInterestConfirmations.workspaceId, workspaceId), onRosterNow(workspaceId)));
}

async function nameOf(db: Executor, userId: string): Promise<string> {
  const [row] = await db.select({ name: users.name }).from(users).where(eq(users.id, userId));
  return row?.name ?? '';
}

/** People by name, then by id so two of one name keep their places. */
function byName(a: { name: string; userId: string }, b: { name: string; userId: string }) {
  return a.name.localeCompare(b.name) || a.userId.localeCompare(b.userId);
}

/** The register as the reader sees it: everyone on it, and the reader always, by name. */
export async function registerOf(
  db: Executor,
  workspaceId: string,
  readerId: string,
): Promise<PersonView[]> {
  const [entries, confirmations] = await Promise.all([
    entriesOnRoster(db, workspaceId),
    confirmationsOnRoster(db, workspaceId),
  ]);
  const people = new Map<string, PersonView>();
  const personOf = (userId: string, name: string): PersonView =>
    people.get(userId) ?? { userId, name, entries: [], confirmedAt: null };
  for (const { entry, name } of entries) {
    const person = personOf(entry.userId, name);
    people.set(entry.userId, { ...person, entries: [...person.entries, entryView(entry)] });
  }
  for (const { userId, name, confirmedAt } of confirmations) {
    people.set(userId, { ...personOf(userId, name), confirmedAt });
  }
  if (!people.has(readerId)) {
    people.set(readerId, personOf(readerId, await nameOf(db, readerId)));
  }
  return [...people.values()].sort(byName);
}
