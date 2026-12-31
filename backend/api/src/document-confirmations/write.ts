import {
  type AuditActor,
  documentConfirmPeople,
  documentConfirmRounds,
  memberNow,
  notify,
  recordAudit,
  type Tx,
  users,
  workspaceMembers,
} from '@robis/database';
import {
  DOCUMENT_CONFIRM_REMIND_GAP_MS,
  type NotificationChange,
  versionLabel,
} from '@robis/shared';
import { and, eq, inArray, isNull, lt, ne, or, type SQL, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import {
  type ConfirmDocument,
  countedPeople,
  currentVersion,
  mayOpen,
  notYetConfirmed,
  openRound,
  type RoundRow,
  waiting,
} from './store.ts';

/**
 * Changes to read and confirm rounds, each inside the caller's transaction
 * with the document locked, so two asks queue. Every change is in the
 * trail; the people asked are told in the app, by email and by push as
 * their settings say.
 */

type Actor = AuditActor & { id: string };
type At = { workspaceId: string; document: ConfirmDocument };

const noRound = () => ApiError.conflict('Nobody is asked to confirm this document now', 'no_round');

/** A workspace member column, named in full for the board check's subquery. */
const MEMBER = sql.raw('"workspace_members"."user_id"');

/** Of the workspace's people today, never agents, those who may open the document. */
async function peopleWhoMayOpen(tx: Tx, at: At, narrowed: SQL | undefined) {
  const rows = await tx
    .select({ userId: workspaceMembers.userId })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, at.workspaceId),
        memberNow(),
        ne(users.kind, 'agent'),
        mayOpen(MEMBER, at.document.projectId),
        narrowed,
      ),
    );
  return rows.map((row) => row.userId);
}

/** Every member (not a guest) who may open the document. */
const everyoneAsked = (tx: Tx, at: At) =>
  peopleWhoMayOpen(tx, at, ne(workspaceMembers.role, 'GUEST'));

/** The people named, each a person in the workspace today who may open the document, or a 400. */
async function chosenAsked(tx: Tx, at: At, userIds: readonly string[]) {
  const found = await peopleWhoMayOpen(tx, at, inArray(workspaceMembers.userId, [...userIds]));
  if (found.length !== userIds.length) {
    throw ApiError.badRequest(
      'Ask only people in this workspace who can open this document',
      'person_not_found',
    );
  }
  return found;
}

/** Tell the people asked, the asker aside, that a document waits for them to confirm it. */
async function tellPeople(
  tx: Tx,
  actor: Actor,
  at: At & { round: RoundRow; people: readonly string[] },
  change: NotificationChange,
  key: string,
) {
  const { round, document } = at;
  await notify(
    tx,
    at.people
      .filter((userId) => userId !== actor.id)
      .map((userId) => ({
        userId,
        workspaceId: at.workspaceId,
        actorId: actor.id,
        kind: 'document_confirm',
        entityType: 'document',
        entityId: document.id,
        dedupeKey: `document_confirm:${round.id}:${key}`,
        payload: { documentId: document.id, title: document.title, change, dueOn: round.dueOn },
      })),
  );
}

/** Open a round on the text as it reads now, asking these people, and tell them. */
async function openWith(
  tx: Tx,
  actor: Actor,
  at: At,
  round: { everyone: boolean; dueOn: string | null; people: readonly string[]; again: boolean },
) {
  if (round.people.length === 0) {
    throw ApiError.conflict('Nobody who can open this document is left to ask', 'nobody_to_ask');
  }
  const [row] = await tx
    .insert(documentConfirmRounds)
    .values({
      workspaceId: at.workspaceId,
      documentId: at.document.id,
      contentHash: await currentVersion(tx, at.document.id),
      askedBy: actor.id,
      everyone: round.everyone,
      dueOn: round.dueOn,
    })
    .returning();
  if (!row) throw new Error('document_confirm_rounds insert returned nothing');
  await tx
    .insert(documentConfirmPeople)
    .values(
      round.people.map((userId) => ({ roundId: row.id, workspaceId: at.workspaceId, userId })),
    );
  await recordAudit(tx, actor, {
    workspaceId: at.workspaceId,
    entityType: 'document',
    entityId: at.document.id,
    eventType: 'document.confirm_asked',
    payload: {
      title: at.document.title,
      people: round.people.length,
      everyone: round.everyone,
      again: round.again,
      version: versionLabel(row.contentHash),
    },
  });
  const change = 'confirm_asked' satisfies NotificationChange;
  await tellPeople(tx, actor, { ...at, round: row, people: round.people }, change, 'asked');
}

function assertPublished(document: ConfirmDocument) {
  if (document.draft) {
    throw ApiError.conflict('Publish it before asking people to confirm it', 'draft_not_asked');
  }
}

/** Ask everyone, or the people named, to confirm the document as it reads now. */
export async function askToConfirm(
  tx: Tx,
  actor: Actor,
  at: At,
  input: { everyone: boolean; userIds: readonly string[]; dueOn: string | null },
) {
  assertPublished(at.document);
  if (await openRound(tx, at.workspaceId, at.document.id)) {
    throw ApiError.conflict(
      'People are already asked to confirm this document: close that round first',
      'round_open',
    );
  }
  const people = input.everyone
    ? await everyoneAsked(tx, at)
    : await chosenAsked(tx, at, input.userIds);
  await openWith(tx, actor, at, { ...input, people, again: false });
}

/**
 * Ask again after the text changed: close the open round (kept, with its
 * confirmations) and ask its people again about the text as it reads now.
 * Asked of everyone, everyone today; else those still counted.
 */
export async function askAgain(tx: Tx, actor: Actor, at: At, given: string | null | undefined) {
  const round = await openRound(tx, at.workspaceId, at.document.id);
  if (!round) throw noRound();
  if ((await currentVersion(tx, at.document.id)) === round.contentHash) {
    throw ApiError.conflict('The text has not changed since people were asked', 'text_unchanged');
  }
  await closeRow(tx, round);
  const people = round.everyone
    ? await everyoneAsked(tx, at)
    : (await countedPeople(tx, round, at.document.projectId)).map((person) => person.userId);
  // The same due day as before, unless another is given or it has passed.
  const today = new Date().toISOString().slice(0, 10);
  const kept = round.dueOn && round.dueOn >= today ? round.dueOn : null;
  const dueOn = given === undefined ? kept : given;
  await openWith(tx, actor, at, { everyone: round.everyone, dueOn, people, again: true });
}

async function closeRow(tx: Tx, round: RoundRow) {
  await tx
    .update(documentConfirmRounds)
    .set({ closedAt: new Date() })
    .where(and(eq(documentConfirmRounds.id, round.id), isNull(documentConfirmRounds.closedAt)));
}

/**
 * Confirm the viewer has read the document, recording the text as it
 * reads now: only someone asked in the open round. Already confirmed
 * changes nothing. Returns whether anything changed.
 */
export async function confirmRead(tx: Tx, actor: Actor, at: At): Promise<boolean> {
  const round = await openRound(tx, at.workspaceId, at.document.id);
  const notAsked = () =>
    new ApiError(403, 'not_asked', 'You are not asked to confirm this document');
  if (!round) throw notAsked();
  const hash = await currentVersion(tx, at.document.id);
  const updated = await tx
    .update(documentConfirmPeople)
    .set({ confirmedAt: new Date(), confirmedHash: hash })
    .where(
      and(
        eq(documentConfirmPeople.workspaceId, at.workspaceId),
        eq(documentConfirmPeople.roundId, round.id),
        eq(documentConfirmPeople.userId, actor.id),
        notYetConfirmed(),
      ),
    )
    .returning({ userId: documentConfirmPeople.userId });
  if (updated.length === 0) {
    const [row] = await tx
      .select({ userId: documentConfirmPeople.userId })
      .from(documentConfirmPeople)
      .where(
        and(
          eq(documentConfirmPeople.roundId, round.id),
          eq(documentConfirmPeople.userId, actor.id),
        ),
      );
    if (!row) throw notAsked();
    return false;
  }
  await recordAudit(tx, actor, {
    workspaceId: at.workspaceId,
    entityType: 'document',
    entityId: at.document.id,
    eventType: 'document.confirmed',
    payload: { title: at.document.title, version: versionLabel(hash) },
  });
  return true;
}

/** Remind everyone still counted who has not confirmed: at most once a day per round. */
export async function remindWaiting(tx: Tx, actor: Actor, at: At, now: Date) {
  const round = await openRound(tx, at.workspaceId, at.document.id);
  if (!round) throw noRound();
  const people = waiting(await countedPeople(tx, round, at.document.projectId));
  if (people.length === 0) {
    throw ApiError.conflict('Everyone asked has confirmed', 'nobody_waiting');
  }
  const since = new Date(now.getTime() - DOCUMENT_CONFIRM_REMIND_GAP_MS);
  const marked = await tx
    .update(documentConfirmRounds)
    .set({ lastRemindedAt: now })
    .where(
      and(
        eq(documentConfirmRounds.id, round.id),
        or(
          isNull(documentConfirmRounds.lastRemindedAt),
          lt(documentConfirmRounds.lastRemindedAt, since),
        ),
      ),
    )
    .returning({ id: documentConfirmRounds.id });
  if (marked.length === 0) {
    throw ApiError.conflict('A reminder went less than a day ago', 'reminded_recently');
  }
  await recordAudit(tx, actor, {
    workspaceId: at.workspaceId,
    entityType: 'document',
    entityId: at.document.id,
    eventType: 'document.confirm_reminded',
    payload: { title: at.document.title, people: people.length },
  });
  const ids = people.map((person) => person.userId);
  const change = 'confirm_reminder' satisfies NotificationChange;
  await tellPeople(
    tx,
    actor,
    { ...at, round, people: ids },
    change,
    `reminder:${now.toISOString()}`,
  );
}

/** Close the open round: kept, with who confirmed, and closed to more confirmations. */
export async function closeRound(tx: Tx, actor: Actor, at: At) {
  const round = await openRound(tx, at.workspaceId, at.document.id);
  if (!round) throw noRound();
  const people = await countedPeople(tx, round, at.document.projectId);
  await closeRow(tx, round);
  await recordAudit(tx, actor, {
    workspaceId: at.workspaceId,
    entityType: 'document',
    entityId: at.document.id,
    eventType: 'document.confirm_closed',
    payload: {
      title: at.document.title,
      confirmed: people.length - waiting(people).length,
      total: people.length,
    },
  });
}
