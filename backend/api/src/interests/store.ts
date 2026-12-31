import {
  type Executor,
  memberInterestConfirmations,
  memberInterests,
  memberNow,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import {
  type InterestDueReason,
  interestConfirmationDue,
  isUuid,
  MY_INTEREST_CONFIRMATIONS_SHOWN,
  ROSTER_ROLES,
  type UserKind,
} from '@robis/shared';
import { and, asc, eq, inArray, max } from 'drizzle-orm';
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

/**
 * An entry as the API shows it to `readerId`: the name it watches for only
 * to the entry's own person, and null to anyone else.
 */
export function entryView(row: EntryRow, readerId: string = row.userId) {
  return {
    id: row.id,
    kind: row.kind,
    description: row.description,
    since: row.since,
    watchFor: row.userId === readerId ? row.watchFor : null,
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
    const shown = entryView(entry, readerId);
    people.set(entry.userId, { ...person, entries: [...person.entries, shown] });
  }
  for (const { userId, name, confirmedAt } of confirmations) {
    people.set(userId, { ...personOf(userId, name), confirmedAt });
  }
  if (!people.has(readerId)) {
    people.set(readerId, personOf(readerId, await nameOf(db, readerId)));
  }
  return [...people.values()].sort(byName);
}

/**
 * Who on the roster today is due to confirm their register, and why: the
 * whole roster, listed on the page or not. Organization mode is on, as
 * the routes check before reading.
 */
export async function dueOnRoster(
  db: Executor,
  workspaceId: string,
  now: Date,
): Promise<Map<string, InterestDueReason>> {
  const [roster, confirmations, changes] = await Promise.all([
    db
      .select({ userId: workspaceMembers.userId, role: workspaceMembers.role, kind: users.kind })
      .from(workspaceMembers)
      .innerJoin(users, eq(users.id, workspaceMembers.userId))
      .where(onRosterNow(workspaceId)),
    db
      .select({
        userId: memberInterestConfirmations.userId,
        confirmedAt: memberInterestConfirmations.confirmedAt,
      })
      .from(memberInterestConfirmations)
      .where(eq(memberInterestConfirmations.workspaceId, workspaceId)),
    db
      .select({ userId: memberInterests.userId, changedAt: max(memberInterests.updatedAt) })
      .from(memberInterests)
      .where(eq(memberInterests.workspaceId, workspaceId))
      .groupBy(memberInterests.userId),
  ]);
  const confirmedOf = new Map(confirmations.map((row) => [row.userId, row.confirmedAt]));
  const changedOf = new Map(changes.map((row) => [row.userId, row.changedAt]));
  const due = new Map<string, InterestDueReason>();
  for (const person of roster) {
    const reason = interestConfirmationDue({
      organizationMode: true,
      role: person.role,
      userKind: person.kind,
      memberToday: true,
      confirmedAt: confirmedOf.get(person.userId) ?? null,
      lastChangedAt: changedOf.get(person.userId) ?? null,
      now,
    });
    if (reason) due.set(person.userId, reason);
  }
  return due;
}

export type MyDueRegister = {
  workspaceId: string;
  workspaceName: string;
  reason: InterestDueReason;
  confirmedAt: Date | null;
};

/**
 * Every workspace in organization mode where this person is a member and
 * up today and due to confirm their register, by workspace name. Where a
 * workspace asks for two-factor and they have none, it is left out, as
 * its notices are.
 */
export async function myDueRegisters(
  db: Executor,
  user: { id: string; kind: UserKind; hasTwoFactor: boolean },
  now: Date,
): Promise<MyDueRegister[]> {
  const [memberships, confirmations, changes] = await Promise.all([
    db
      .select({
        workspaceId: workspaces.id,
        workspaceName: workspaces.name,
        organizationMode: workspaces.organizationMode,
        role: workspaceMembers.role,
      })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
      .where(
        and(
          eq(workspaceMembers.userId, user.id),
          memberNow(),
          inArray(workspaceMembers.role, ROSTER_ROLES),
          eq(workspaces.organizationMode, true),
          user.hasTwoFactor ? undefined : eq(workspaces.requireTwoFactor, false),
        ),
      )
      .orderBy(asc(workspaces.name), asc(workspaces.id)),
    db
      .select({
        workspaceId: memberInterestConfirmations.workspaceId,
        confirmedAt: memberInterestConfirmations.confirmedAt,
      })
      .from(memberInterestConfirmations)
      .where(eq(memberInterestConfirmations.userId, user.id)),
    db
      .select({
        workspaceId: memberInterests.workspaceId,
        changedAt: max(memberInterests.updatedAt),
      })
      .from(memberInterests)
      .where(eq(memberInterests.userId, user.id))
      .groupBy(memberInterests.workspaceId),
  ]);
  const confirmedOf = new Map(confirmations.map((row) => [row.workspaceId, row.confirmedAt]));
  const changedOf = new Map(changes.map((row) => [row.workspaceId, row.changedAt]));
  const due: MyDueRegister[] = [];
  for (const here of memberships) {
    const confirmedAt = confirmedOf.get(here.workspaceId) ?? null;
    const reason = interestConfirmationDue({
      organizationMode: here.organizationMode,
      role: here.role,
      userKind: user.kind,
      memberToday: true,
      confirmedAt,
      lastChangedAt: changedOf.get(here.workspaceId) ?? null,
      now,
    });
    if (reason) {
      due.push({
        workspaceId: here.workspaceId,
        workspaceName: here.workspaceName,
        reason,
        confirmedAt,
      });
    }
  }
  return due.slice(0, MY_INTEREST_CONFIRMATIONS_SHOWN);
}
