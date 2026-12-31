import {
  type AuditActor,
  comments,
  decisionFollows,
  decisionOptions,
  decisionSources,
  decisions,
  type Executor,
  holdLock,
  memberNow,
  messages,
  notify,
  recordAudit,
  spaceReplies,
  spaceThreads,
  type Tx,
  users,
  workspaceMembers,
} from '@robis/database';
import {
  type DecisionActor,
  type DecisionReplaceKind,
  type DecisionSourceKind,
  decideRefusal,
  decisionKey,
  mayActOnDecision,
} from '@robis/shared';
import { and, asc, eq, inArray, max, ne } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { loadProject } from '../routes/projects.ts';
import { checkSource, type SourceReader } from './sources.ts';
import { decisionIn } from './store.ts';
import { decisionContentHash, storedWords } from './verify.ts';

/** Numbers and limits per workspace are taken one writer at a time. */
const numberLock = (workspaceId: string) => `decisions:${workspaceId}`;

export type OptionInput = { label: string; chosen: boolean; reason?: string | null };
export type SourceInput = { kind: DecisionSourceKind; refId: string };

export type DecisionInput = {
  title: string;
  statement: string;
  rationale?: string | null;
  confidence?: 'low' | 'medium' | 'high';
  ownerId?: string | null;
  projectId?: string | null;
  revisitOn?: string | null;
  options?: readonly OptionInput[];
  sources?: readonly SourceInput[];
};

/** Who proposes: as the audit trail names them, and as sources are checked for them. */
export type Writer = { actor: AuditActor; reader: SourceReader; agent: boolean };

const about = (workspaceId: string, decisionId: string) => ({
  workspaceId,
  entityType: 'decision',
  entityId: decisionId,
});

/** The owner's name kept beside an event, not in it, so erasing them erases it there. */
async function ownerPersonal(tx: Executor, ownerId: string | null) {
  if (!ownerId) return undefined;
  const [person] = await tx.select({ name: users.name }).from(users).where(eq(users.id, ownerId));
  return person ? { subjectId: ownerId, fields: { ownerName: person.name } } : undefined;
}

/** An owner must be a person in this workspace: not an agent, not a stranger. */
export async function checkOwner(
  db: Executor,
  workspaceId: string,
  ownerId: string | null | undefined,
) {
  if (!ownerId) return;
  const [person] = await db
    .select({ id: users.id })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, ownerId),
        memberNow(),
        eq(users.kind, 'human'),
      ),
    );
  if (!person) {
    throw ApiError.badRequest('The owner must be a person in this workspace', 'bad_owner');
  }
}

/** Options in the order given, numbered from zero. */
function optionRows(workspaceId: string, decisionId: string, options: readonly OptionInput[]) {
  return options.map((option, position) => ({
    decisionId,
    workspaceId,
    position,
    label: option.label,
    chosen: option.chosen,
    reason: option.reason ?? null,
  }));
}

/**
 * The people who wrote a source: they follow a decision made from their
 * words. People only; an agent hears nothing.
 */
async function sourceAuthors(tx: Executor, workspaceId: string, source: SourceInput) {
  const byKind = {
    message: () =>
      tx
        .select({ id: messages.authorId })
        .from(messages)
        .where(and(eq(messages.id, source.refId), eq(messages.workspaceId, workspaceId))),
    thread: () =>
      tx
        .select({ id: spaceThreads.authorId })
        .from(spaceThreads)
        .where(and(eq(spaceThreads.id, source.refId), eq(spaceThreads.workspaceId, workspaceId))),
    reply: () =>
      tx
        .select({ id: spaceReplies.authorId })
        .from(spaceReplies)
        .where(and(eq(spaceReplies.id, source.refId), eq(spaceReplies.workspaceId, workspaceId))),
    comment: () =>
      tx
        .select({ id: comments.authorId })
        .from(comments)
        .where(and(eq(comments.id, source.refId), eq(comments.workspaceId, workspaceId))),
  } as const;
  const read = byKind[source.kind as keyof typeof byKind];
  return read ? (await read()).map((row) => row.id) : [];
}

/** These people follow the decision, if they are people; already following changes nothing. */
async function follow(
  tx: Executor,
  workspaceId: string,
  decisionId: string,
  userIds: readonly (string | null)[],
) {
  const ids = [...new Set(userIds.filter((id): id is string => id !== null))];
  if (ids.length === 0) return;
  const people = await tx
    .select({ id: users.id })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        inArray(workspaceMembers.userId, ids),
        memberNow(),
        eq(users.kind, 'human'),
      ),
    );
  if (people.length === 0) return;
  await tx
    .insert(decisionFollows)
    .values(people.map((person) => ({ decisionId, userId: person.id, workspaceId })))
    .onConflictDoNothing();
}

/**
 * Link a source, if it is not linked already: checked first (never a
 * direct message, and something the writer may read), its writers made
 * followers, and the link recorded. Says whether it was new.
 */
export async function linkSource(
  tx: Tx,
  writer: Writer,
  decision: { workspaceId: string; id: string; number: number },
  source: SourceInput,
): Promise<boolean> {
  await checkSource(tx, decision.workspaceId, writer.reader, source);
  const [made] = await tx
    .insert(decisionSources)
    .values({
      decisionId: decision.id,
      workspaceId: decision.workspaceId,
      kind: source.kind,
      refId: source.refId,
      addedById: writer.actor.id,
    })
    .onConflictDoNothing()
    .returning({ refId: decisionSources.refId });
  if (!made) return false;
  await follow(
    tx,
    decision.workspaceId,
    decision.id,
    await sourceAuthors(tx, decision.workspaceId, source),
  );
  await recordAudit(tx, writer.actor, {
    ...about(decision.workspaceId, decision.id),
    eventType: 'decision.source_added',
    payload: { number: decision.number, key: decisionKey(decision.number), kind: source.kind },
  });
  return true;
}

/**
 * Propose a decision, fresh or as a correction of a decided one, in one
 * transaction: its number taken under a lock per workspace (so two made at
 * once never share one, and a rollback leaves no gap), its options and
 * sources, its proposer, owner and source writers as followers, and the
 * `decision.proposed` event. Returns its id.
 */
/**
 * The workspace's next decision number. The caller holds the workspace's
 * decision lock (`holdDecisionLock`) for the rest of its transaction, so no
 * two writers read the same highest number, and a rollback leaves no gap.
 */
export async function nextNumber(tx: Tx, workspaceId: string): Promise<number> {
  const [{ top } = { top: 0 }] = await tx
    .select({ top: max(decisions.number) })
    .from(decisions)
    .where(eq(decisions.workspaceId, workspaceId));
  return (top ?? 0) + 1;
}

/** Hold the workspace's decision lock until the transaction ends. */
export const holdDecisionLock = (tx: Tx, workspaceId: string) =>
  holdLock(tx, numberLock(workspaceId));

export async function proposeDecision(
  tx: Tx,
  workspaceId: string,
  writer: Writer,
  input: DecisionInput,
  replaces: { id: string; how: DecisionReplaceKind } | null = null,
): Promise<string> {
  await holdDecisionLock(tx, workspaceId);
  if (replaces) {
    const target = await decisionIn(tx, workspaceId, replaces.id, writer.reader.id, {
      lock: true,
    });
    if (target.state !== 'decided') {
      throw ApiError.conflict(
        'Only a decided decision can be superseded or reversed',
        'not_decided',
      );
    }
  }
  await checkOwner(tx, workspaceId, input.ownerId);
  // Only a board the writer may read: a private one they are not on is not there.
  const project =
    input.projectId && writer.actor.id
      ? await loadProject(tx, workspaceId, input.projectId, writer.actor.id)
      : null;
  if (input.projectId && !project) throw ApiError.notFound('Project not found');
  const number = await nextNumber(tx, workspaceId);
  const [made] = await tx
    .insert(decisions)
    .values({
      workspaceId,
      projectId: project?.id ?? null,
      number,
      title: input.title,
      statement: input.statement,
      rationale: input.rationale ?? null,
      confidence: input.confidence ?? 'medium',
      ownerId: input.ownerId ?? null,
      proposedById: writer.actor.id,
      revisitOn: input.revisitOn ?? null,
      replacesId: replaces?.id ?? null,
      replaceKind: replaces?.how ?? null,
    })
    .returning({ id: decisions.id });
  const id = made!.id;
  const options = input.options ?? [];
  if (options.length > 0) {
    await tx.insert(decisionOptions).values(optionRows(workspaceId, id, options));
  }
  await follow(tx, workspaceId, id, [writer.agent ? null : writer.actor.id, input.ownerId ?? null]);
  await recordAudit(tx, writer.actor, {
    ...about(workspaceId, id),
    eventType: 'decision.proposed',
    payload: {
      number,
      key: decisionKey(number),
      title: input.title,
      ...(replaces ? { replaces: replaces.id, how: replaces.how } : {}),
    },
    personal: await ownerPersonal(tx, input.ownerId ?? null),
  });
  for (const source of dedupeSources(input.sources ?? [])) {
    await linkSource(tx, writer, { workspaceId, id, number }, source);
  }
  return id;
}

/** Each source once, in the order first given. */
function dedupeSources(sources: readonly SourceInput[]): SourceInput[] {
  const seen = new Set<string>();
  return sources.filter((source) => {
    const key = `${source.kind}:${source.refId.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** What deciding did, for the notices sent after it commits. */
export type Decided = {
  replaced: { id: string; number: number; title: string; how: DecisionReplaceKind } | null;
};

/**
 * Decide a proposed decision: its words hashed and fixed, the hash put in
 * the `decision.decided` event, and a decision it replaces superseded or
 * reversed in the same transaction. Both rows are locked in id order, so
 * two decided at once cannot both replace the same decision.
 */
export async function decideDecision(
  tx: Tx,
  workspaceId: string,
  decisionId: string,
  actor: AuditActor & { id: string },
  /** Who decides, checked again once the row is locked: its owner may have changed meanwhile. */
  decider: DecisionActor,
  /**
   * Decided by a meeting's vote (a motion adopted, O4): the vote is the
   * authority, so whoever closed it need not be the owner or an admin.
   */
  { byVote = false }: { byVote?: boolean } = {},
): Promise<Decided> {
  const first = await decisionIn(tx, workspaceId, decisionId, decider.id);
  const ids = [first.id, first.replacesId].filter((id): id is string => id !== null).sort();
  const locked = new Map<string, Awaited<ReturnType<typeof decisionIn>>>();
  for (const id of ids) {
    locked.set(id, await decisionIn(tx, workspaceId, id, decider.id, { lock: true }));
  }
  const row = locked.get(first.id)!;
  const replaced = row.replacesId ? (locked.get(row.replacesId) ?? null) : null;
  const refused = decideRefusal(row.state, replaced);
  if (refused === 'not_proposed') {
    throw ApiError.conflict('This decision is already decided', 'already_decided');
  }
  if (refused === 'replaced_already') {
    throw ApiError.conflict(
      'The decision this one corrects was replaced by another in the meantime',
      'replaced_already',
    );
  }
  const people = { ownerId: row.ownerId, proposedById: row.proposedById };
  if (!byVote && !mayActOnDecision(row.state, people, decider, 'decide')) {
    throw ApiError.forbidden('Only its owner or an admin may decide it');
  }
  const words = await storedWords(tx, workspaceId, row.id);
  const contentHash = decisionContentHash(words!);
  const now = new Date();
  await tx
    .update(decisions)
    .set({
      status: 'decided',
      decidedAt: now,
      decidedById: actor.id,
      contentHash,
      updatedAt: now,
    })
    .where(and(eq(decisions.id, row.id), eq(decisions.workspaceId, workspaceId)));
  await follow(tx, workspaceId, row.id, [actor.kind === 'human' ? actor.id : null]);
  await recordAudit(tx, actor, {
    ...about(workspaceId, row.id),
    eventType: 'decision.decided',
    payload: { number: row.number, key: decisionKey(row.number), title: row.title, contentHash },
    personal: await ownerPersonal(tx, row.ownerId),
  });
  if (!replaced || !row.replaceKind) return { replaced: null };
  const how = row.replaceKind;
  await tx
    .update(decisions)
    .set({
      status: how === 'reverse' ? 'reversed' : 'superseded',
      supersededById: row.id,
      updatedAt: now,
    })
    .where(and(eq(decisions.id, replaced.id), eq(decisions.workspaceId, workspaceId)));
  await recordAudit(tx, actor, {
    ...about(workspaceId, replaced.id),
    eventType: how === 'reverse' ? 'decision.reversed' : 'decision.superseded',
    payload: {
      number: replaced.number,
      key: decisionKey(replaced.number),
      title: replaced.title,
      by: row.id,
      byKey: decisionKey(row.number),
    },
  });
  return { replaced: { id: replaced.id, number: replaced.number, title: replaced.title, how } };
}

/**
 * Tell those following a replaced decision that it was superseded or
 * reversed: everyone but whoever did it, once per decision replaced.
 */
export async function tellFollowers(
  db: Executor,
  workspaceId: string,
  actorId: string,
  replaced: NonNullable<Decided['replaced']>,
) {
  const followers = await db
    .select({ userId: decisionFollows.userId })
    .from(decisionFollows)
    .where(
      and(
        eq(decisionFollows.workspaceId, workspaceId),
        eq(decisionFollows.decisionId, replaced.id),
        ne(decisionFollows.userId, actorId),
      ),
    )
    .orderBy(asc(decisionFollows.userId));
  const key = decisionKey(replaced.number);
  await notify(
    db,
    followers.map((follower) => ({
      userId: follower.userId,
      workspaceId,
      actorId,
      kind: 'decision_replaced',
      entityType: 'decision',
      entityId: replaced.id,
      // Replaced once, ever: a decision is superseded or reversed one time.
      dedupeKey: `decision_replaced:${replaced.id}`,
      payload: {
        decisionId: replaced.id,
        decisionKey: key,
        title: `${key} ${replaced.title}`,
        change: replaced.how === 'reverse' ? 'reversed' : 'superseded',
      },
    })),
  );
}

/** Replace a proposed decision's options with these, in their order. */
export async function replaceOptions(
  tx: Executor,
  workspaceId: string,
  decisionId: string,
  options: readonly OptionInput[],
) {
  await tx
    .delete(decisionOptions)
    .where(
      and(eq(decisionOptions.decisionId, decisionId), eq(decisionOptions.workspaceId, workspaceId)),
    );
  if (options.length > 0) {
    await tx.insert(decisionOptions).values(optionRows(workspaceId, decisionId, options));
  }
}
