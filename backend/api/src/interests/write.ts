import {
  type AuditActor,
  memberInterestConfirmations,
  memberInterests,
  recordAudit,
  type Tx,
  workspaceMembers,
} from '@robis/database';
import { INTEREST_ENTRIES_MAX, type InterestKind } from '@robis/shared';
import { and, count, eq, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { type EntryRow, entryIn } from './store.ts';

/**
 * Changes to the register of interests (organization mode). Each person
 * changes only their own entries: an owner or admin reads everyone's, and
 * may not put words in anyone else's. The trail says what happened and
 * the kind of entry, never the description or the name it watches for.
 * Changing an entry leaves the confirmation as it was; the page says when
 * an entry changed after it.
 */

type Actor = AuditActor & { id: string };

type EntryInput = {
  kind: InterestKind;
  description: string;
  since?: string | null;
  watchFor?: string | null;
};

function trail(tx: Tx, actor: Actor, row: EntryRow, eventType: string) {
  return recordAudit(tx, actor, {
    workspaceId: row.workspaceId,
    entityType: 'member_interest',
    entityId: row.id,
    eventType,
    payload: { kind: row.kind },
  });
}

/** The entry, which must be the actor's own, held for the change. */
async function ownEntry(tx: Tx, actor: Actor, workspaceId: string, entryId: string) {
  const row = await entryIn(tx, workspaceId, entryId, { lock: true });
  if (row.userId !== actor.id) {
    throw ApiError.forbidden('Only the person whose entry it is may change it');
  }
  return row;
}

/** Add an entry to the actor's own register, at most INTEREST_ENTRIES_MAX each. */
export async function addEntry(
  tx: Tx,
  actor: Actor,
  workspaceId: string,
  input: EntryInput,
): Promise<EntryRow> {
  // Their membership row is held, so two adds at once count one after the other.
  await tx
    .select({ userId: workspaceMembers.userId })
    .from(workspaceMembers)
    .where(
      and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, actor.id)),
    )
    .for('no key update');
  const [held] = await tx
    .select({ n: count() })
    .from(memberInterests)
    .where(and(eq(memberInterests.workspaceId, workspaceId), eq(memberInterests.userId, actor.id)));
  if ((held?.n ?? 0) >= INTEREST_ENTRIES_MAX) {
    throw ApiError.conflict(
      `A register holds at most ${INTEREST_ENTRIES_MAX} entries each`,
      'register_full',
    );
  }
  const [row] = await tx
    .insert(memberInterests)
    .values({
      workspaceId,
      userId: actor.id,
      kind: input.kind,
      description: input.description,
      since: input.since ?? null,
      watchFor: input.watchFor ?? null,
    })
    .returning();
  if (!row) throw new Error('member_interests insert returned no row');
  await trail(tx, actor, row, 'interest.added');
  return row;
}

/** Change one of the actor's own entries; its time of change moves on. */
export async function changeEntry(
  tx: Tx,
  actor: Actor,
  ctx: { workspaceId: string; entryId: string; input: Partial<EntryInput> },
): Promise<EntryRow> {
  const before = await ownEntry(tx, actor, ctx.workspaceId, ctx.entryId);
  const { kind, description, since, watchFor } = ctx.input;
  const [row] = await tx
    .update(memberInterests)
    .set({
      ...(kind === undefined ? {} : { kind }),
      ...(description === undefined ? {} : { description }),
      ...(since === undefined ? {} : { since }),
      ...(watchFor === undefined ? {} : { watchFor }),
      updatedAt: sql`now()`,
    })
    .where(eq(memberInterests.id, before.id))
    .returning();
  if (!row) throw ApiError.notFound('Entry not found');
  await trail(tx, actor, row, 'interest.changed');
  return row;
}

/** Remove one of the actor's own entries. */
export async function removeEntry(
  tx: Tx,
  actor: Actor,
  ctx: { workspaceId: string; entryId: string },
): Promise<void> {
  const row = await ownEntry(tx, actor, ctx.workspaceId, ctx.entryId);
  await tx.delete(memberInterests).where(eq(memberInterests.id, row.id));
  await trail(tx, actor, row, 'interest.removed');
}

/** Say the actor's register is complete and up to date as of now. */
export async function confirmRegister(tx: Tx, actor: Actor, workspaceId: string): Promise<Date> {
  const [row] = await tx
    .insert(memberInterestConfirmations)
    .values({ workspaceId, userId: actor.id })
    .onConflictDoUpdate({
      target: [memberInterestConfirmations.workspaceId, memberInterestConfirmations.userId],
      set: { confirmedAt: sql`now()` },
    })
    .returning({ confirmedAt: memberInterestConfirmations.confirmedAt });
  if (!row) throw new Error('member_interest_confirmations upsert returned no row');
  const [held] = await tx
    .select({ n: count() })
    .from(memberInterests)
    .where(and(eq(memberInterests.workspaceId, workspaceId), eq(memberInterests.userId, actor.id)));
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'interest_register',
    entityId: actor.id,
    eventType: 'interest.confirmed',
    payload: { entries: held?.n ?? 0 },
  });
  return row.confirmedAt;
}
