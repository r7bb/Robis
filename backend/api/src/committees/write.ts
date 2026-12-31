import {
  type AuditActor,
  committeeMembers,
  committees,
  documents,
  documentVisibleTo,
  holdLock,
  memberNow,
  recordAudit,
  type Tx,
  users,
  workspaceMembers,
} from '@robis/database';
import { COMMITTEES_MAX, sameCommitteeName } from '@robis/shared';
import { and, eq, inArray, notInArray } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { onRoster } from '../organization/roster.ts';
import { holdMembership } from '../service-hours/write.ts';
import { type CommitteeRow, committeeIn } from './store.ts';

/**
 * Changes to the register of board committees (organization mode), each
 * inside the caller's transaction and in the trail. Owners and admins add,
 * change and remove committees and set who sits on them, at most
 * COMMITTEES_MAX a workspace, one name once whatever its case. A chair
 * and members must be on the roster here today; their membership rows are
 * held while the change is made, so someone removed at that moment is
 * never left on a committee. The trail names the committee, nothing more.
 */

export type Writer = AuditActor & { id: string };

export type CommitteeFields = {
  name: string;
  purpose?: string | null;
  chairId?: string | null;
  memberIds?: readonly string[];
  termsDocumentId?: string | null;
  termsReviewOn?: string | null;
};

export type CommitteeChange = Readonly<Partial<CommitteeFields>>;

/** Adds and renames in one workspace wait for each other, so the limit and the names hold. */
const registerLock = (workspaceId: string) => `committees:${workspaceId}`;

const badPerson = () => ApiError.badRequest('Choose members of this workspace', 'bad_person');

/**
 * Everyone named must be on the roster here today (members and up,
 * people only), or a 400. Their membership rows are held until the change
 * is made: leaving or being removed waits, then forgets them.
 */
async function holdPeople(tx: Tx, workspaceId: string, userIds: readonly string[]) {
  const wanted = [...new Set(userIds)];
  if (wanted.length === 0) return;
  const found = await tx
    .select({ userId: workspaceMembers.userId })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(onRoster(workspaceId), memberNow(), inArray(workspaceMembers.userId, wanted)))
    .for('share', { of: workspaceMembers });
  if (found.length !== wanted.length) throw badPerson();
}

/** A published document of this workspace the writer may open, or a 400. */
async function checkDocument(
  tx: Tx,
  workspaceId: string,
  writerId: string,
  documentId: string | null | undefined,
) {
  if (!documentId) return;
  const [found] = await tx
    .select({ id: documents.id })
    .from(documents)
    .where(
      and(
        eq(documents.id, documentId),
        eq(documents.workspaceId, workspaceId),
        eq(documents.draft, false),
        documentVisibleTo(writerId),
      ),
    )
    .for('share', { of: documents });
  if (!found) {
    throw ApiError.badRequest('Choose a document in this workspace', 'bad_document');
  }
}

function trail(tx: Tx, writer: Writer, row: CommitteeRow, eventType: string) {
  return recordAudit(tx, writer, {
    workspaceId: row.workspaceId,
    entityType: 'committee',
    entityId: row.id,
    eventType,
    payload: { name: row.name },
  });
}

const taken = () =>
  ApiError.conflict('A committee of that name is already in the register', 'committee_exists');

/** Throws when another committee here has `name`, whatever its case. */
async function assertNameFree(tx: Tx, workspaceId: string, name: string, except?: string) {
  const list = await tx
    .select({ id: committees.id, name: committees.name })
    .from(committees)
    .where(eq(committees.workspaceId, workspaceId));
  if (list.some((row) => row.id !== except && sameCommitteeName(row.name, name))) throw taken();
  return list.length;
}

/** Who sits on the committee: those named stay or join, everyone else leaves it. */
async function setMembers(tx: Tx, row: CommitteeRow, memberIds: readonly string[]): Promise<void> {
  await tx
    .delete(committeeMembers)
    .where(
      and(
        eq(committeeMembers.committeeId, row.id),
        eq(committeeMembers.workspaceId, row.workspaceId),
        memberIds.length > 0 ? notInArray(committeeMembers.userId, [...memberIds]) : undefined,
      ),
    );
  if (memberIds.length === 0) return;
  await tx
    .insert(committeeMembers)
    .values(
      memberIds.map((userId) => ({ committeeId: row.id, workspaceId: row.workspaceId, userId })),
    )
    .onConflictDoNothing();
}

/** The chair sits as chair, never also among the members, whatever the request named. */
async function chairApart(tx: Tx, row: CommitteeRow): Promise<void> {
  if (!row.chairId) return;
  await tx
    .delete(committeeMembers)
    .where(
      and(
        eq(committeeMembers.committeeId, row.id),
        eq(committeeMembers.workspaceId, row.workspaceId),
        eq(committeeMembers.userId, row.chairId),
      ),
    );
}

/** The people a change names: its chair and its members. */
const peopleIn = (fields: CommitteeChange) => [
  ...(fields.chairId ? [fields.chairId] : []),
  ...(fields.memberIds ?? []),
];

/** Add a committee to the end of the register. */
export async function addCommittee(
  tx: Tx,
  workspaceId: string,
  writer: Writer,
  input: CommitteeFields,
): Promise<CommitteeRow> {
  await holdLock(tx, registerLock(workspaceId));
  const held = await assertNameFree(tx, workspaceId, input.name);
  if (held >= COMMITTEES_MAX) {
    throw ApiError.conflict(
      `The register holds at most ${COMMITTEES_MAX} committees`,
      'committees_full',
    );
  }
  await holdPeople(tx, workspaceId, peopleIn(input));
  await checkDocument(tx, workspaceId, writer.id, input.termsDocumentId);
  const [row] = await tx
    .insert(committees)
    .values({
      workspaceId,
      name: input.name,
      purpose: input.purpose ?? null,
      chairId: input.chairId ?? null,
      termsDocumentId: input.termsDocumentId ?? null,
      termsReviewOn: input.termsReviewOn ?? null,
      createdBy: writer.id,
    })
    .returning();
  if (!row) throw new Error('committees insert returned no row');
  await setMembers(tx, row, input.memberIds ?? []);
  await chairApart(tx, row);
  await trail(tx, writer, row, 'committee.added');
  return row;
}

/** Change a committee, or set who sits on it. */
export async function changeCommittee(
  tx: Tx,
  workspaceId: string,
  writer: Writer,
  ctx: { committeeId: string; change: CommitteeChange },
): Promise<void> {
  const { change } = ctx;
  // The register, then the people, then the committee: leaving takes the
  // people before the committee too, so the two never wait on each other.
  await holdLock(tx, registerLock(workspaceId));
  await holdPeople(tx, workspaceId, peopleIn(change));
  const before = await committeeIn(tx, workspaceId, ctx.committeeId, { lock: true });
  if (change.name !== undefined) await assertNameFree(tx, workspaceId, change.name, before.id);
  await checkDocument(tx, workspaceId, writer.id, change.termsDocumentId);
  const [row] = await tx
    .update(committees)
    .set({
      ...(change.name === undefined ? {} : { name: change.name }),
      ...(change.purpose === undefined ? {} : { purpose: change.purpose }),
      ...(change.chairId === undefined ? {} : { chairId: change.chairId }),
      ...(change.termsDocumentId === undefined ? {} : { termsDocumentId: change.termsDocumentId }),
      ...(change.termsReviewOn === undefined ? {} : { termsReviewOn: change.termsReviewOn }),
      updatedAt: new Date(),
    })
    .where(and(eq(committees.id, before.id), eq(committees.workspaceId, workspaceId)))
    .returning();
  if (!row) throw ApiError.notFound('Committee not found');
  if (change.memberIds !== undefined) await setMembers(tx, row, change.memberIds);
  await chairApart(tx, row);
  await trail(tx, writer, row, 'committee.changed');
}

/** Take a committee off the register; who sat on it goes with it. */
export async function removeCommittee(
  tx: Tx,
  workspaceId: string,
  writer: Writer,
  committeeId: string,
): Promise<void> {
  const row = await committeeIn(tx, workspaceId, committeeId, { lock: true });
  await tx
    .delete(committees)
    .where(and(eq(committees.id, row.id), eq(committees.workspaceId, workspaceId)));
  await trail(tx, writer, row, 'committee.removed');
}

/**
 * Someone leaving or removed is taken off every committee here, and no
 * longer chairs one, so nothing of theirs waits to show again if they
 * ever come back. The membership row first, as adding people takes it;
 * then the chairs, then the places, the order a committee's removal takes.
 */
export async function forgetCommitteeMembership(tx: Tx, workspaceId: string, userId: string) {
  await holdMembership(tx, workspaceId, userId, 'update');
  await tx
    .update(committees)
    .set({ chairId: null, updatedAt: new Date() })
    .where(and(eq(committees.workspaceId, workspaceId), eq(committees.chairId, userId)));
  await tx
    .delete(committeeMembers)
    .where(and(eq(committeeMembers.workspaceId, workspaceId), eq(committeeMembers.userId, userId)));
}
