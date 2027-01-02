import {
  type AuditActor,
  automationRules,
  boardVisibleTo,
  closedStatusList,
  type Database,
  type Executor,
  issueLabels,
  issues,
  issueVisibleTo,
  labels,
  mayReadIssue,
  pgErrorCode,
  projects,
  publishEvent,
  recordAudit,
  type Tx,
} from '@robis/database';
import { contracts, isUuid, LABEL_ISSUES_SHOWN, labelsNamedIn, relabelRule } from '@robis/shared';
import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve, shape } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { withIdempotency } from '../plugins/idempotency.ts';

/**
 * Labels (C1). Members make and delete them (the same people who shape
 * projects); anyone who may edit an issue sets its labels. Every change is
 * in the audit trail and goes through the idempotency ledger.
 */

const UNIQUE_VIOLATION = '23505';

/** A label as the API answers with it. */
const LABEL_ROW = {
  id: labels.id,
  name: labels.name,
  colour: labels.colour,
  description: labels.description,
  createdAt: labels.createdAt,
};

/** A name another label has, in any case, as the conflict the client shows. */
function nameTaken(error: unknown): never {
  if (pgErrorCode(error) === UNIQUE_VIOLATION) {
    throw ApiError.conflict('A label with that name exists already', 'label_exists');
  }
  throw error;
}

/**
 * Of these label ids, those still the workspace's, in the order given. In a
 * transaction, `hold` keeps them from being removed until it commits.
 */
export async function labelsStillHere(
  db: Executor,
  workspaceId: string,
  ids: readonly string[],
  hold = false,
) {
  if (ids.length === 0) return [];
  const query = db
    .select({ id: labels.id })
    .from(labels)
    .where(and(eq(labels.workspaceId, workspaceId), inArray(labels.id, [...ids])));
  const rows = hold ? await query.for('share') : await query;
  const here = new Set(rows.map((row) => row.id));
  return ids.filter((id) => here.has(id));
}

/**
 * Give an issue exactly `wanted` labels, in the caller's transaction, and
 * record it. Only this workspace's labels: another's ids are refused, not
 * attached.
 */
export async function replaceLabels(
  tx: Tx,
  actor: AuditActor,
  { workspaceId, issueId, wanted }: { workspaceId: string; issueId: string; wanted: string[] },
) {
  const [issue] = await tx
    .select({ id: issues.id, projectId: issues.projectId })
    .from(issues)
    .where(and(eq(issues.id, issueId), eq(issues.workspaceId, workspaceId)))
    .for('update');
  if (!issue) throw ApiError.notFound('Issue not found');

  const known = wanted.length
    ? await tx
        .select({ id: labels.id, name: labels.name })
        .from(labels)
        .where(and(eq(labels.workspaceId, workspaceId), inArray(labels.id, wanted)))
    : [];
  if (known.length !== wanted.length) {
    throw ApiError.badRequest('A label is not one of this workspace’s', 'bad_label');
  }

  // Which labels are new to the issue, for the trail and for rules (B9).
  const before = new Set(
    (
      await tx
        .select({ labelId: issueLabels.labelId })
        .from(issueLabels)
        .where(eq(issueLabels.issueId, issueId))
    ).map((row) => row.labelId),
  );
  await tx.delete(issueLabels).where(eq(issueLabels.issueId, issueId));
  if (wanted.length) {
    await tx
      .insert(issueLabels)
      .values(wanted.map((labelId) => ({ issueId, labelId, workspaceId })));
  }
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'issue',
    entityId: issueId,
    eventType: 'issue.labels_changed',
    payload: {
      labels: known.map((label) => label.name).sort(),
      // And which labels, by id (R1): a name may change, the label stays.
      labelIds: known.map((label) => label.id).sort(),
      added: known
        .filter((label) => !before.has(label.id))
        .map((label) => label.name)
        .sort(),
    },
  });
  return issue;
}

/** What a label edit may change; a field left out stays as it is. */
type LabelChange = {
  name?: string;
  colour?: (typeof labels.$inferSelect)['colour'];
  description?: string | null;
};

/** A rule's parts that can name a label (see automation-labels.ts). */
const RULE_PARTS = {
  conditions: automationRules.conditions,
  action: automationRules.action,
  moreActions: automationRules.moreActions,
  branches: automationRules.branches,
};

/**
 * Rules name a label by its words, so when a label is renamed or merged,
 * each of the workspace's rules naming it is made to name the new words,
 * in the caller's transaction, and each rule's own history says why. Anyone
 * who may rename the label may do this to a rule they could not otherwise
 * edit: the rule only follows the label, as its writer meant. Rules are
 * locked in id order, so two renames at once wait rather than deadlock.
 * How many rules changed.
 */
async function relabelRules(
  tx: Tx,
  actor: AuditActor,
  { workspaceId, from, to }: { workspaceId: string; from: string; to: string },
) {
  const rules = await tx
    .select({ id: automationRules.id, name: automationRules.name, ...RULE_PARTS })
    .from(automationRules)
    .where(eq(automationRules.workspaceId, workspaceId))
    .orderBy(asc(automationRules.id))
    .for('update');
  const changed = rules.flatMap((rule) => {
    const next = relabelRule(rule, from, to);
    return next ? [{ rule, next }] : [];
  });
  for (const { rule, next } of changed) {
    await tx
      .update(automationRules)
      .set({ ...next, updatedAt: new Date() })
      .where(eq(automationRules.id, rule.id));
    await recordAudit(tx, actor, {
      workspaceId,
      entityType: 'automation',
      entityId: rule.id,
      eventType: 'automation.updated',
      payload: { name: rule.name, fields: ['conditions'], label: { from, to } },
    });
  }
  return changed.length;
}

/** How many of the workspace's rules name each label, by its name in lower case. */
async function rulesNaming(db: Database, workspaceId: string) {
  const rules = await db
    .select(RULE_PARTS)
    .from(automationRules)
    .where(eq(automationRules.workspaceId, workspaceId));
  const counts = new Map<string, number>();
  for (const name of rules.flatMap((rule) => [...labelsNamedIn(rule)])) {
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return counts;
}

/**
 * Change a label in the caller's transaction and record it, naming it as
 * it was too, so the trail reads as a rename. Only this workspace's label.
 */
async function editLabel(
  tx: Tx,
  actor: AuditActor,
  { workspaceId, labelId, change }: { workspaceId: string; labelId: string; change: LabelChange },
) {
  const mine = and(eq(labels.id, labelId), eq(labels.workspaceId, workspaceId));
  const [before] = await tx.select({ name: labels.name }).from(labels).where(mine).for('update');
  if (!before) throw ApiError.notFound('Label not found');
  const [row] = await tx
    .update(labels)
    .set({
      ...(change.name !== undefined ? { name: change.name } : {}),
      ...(change.colour !== undefined ? { colour: change.colour } : {}),
      ...(change.description !== undefined ? { description: change.description } : {}),
    })
    .where(mine)
    .returning(LABEL_ROW);
  const rules = await relabelRules(tx, actor, { workspaceId, from: before.name, to: row!.name });
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'label',
    entityId: labelId,
    eventType: 'label.updated',
    payload: {
      name: row!.name,
      from: before.name,
      rules,
      colour: row!.colour,
      // Which fields, not their text: a description-only edit still shows.
      changed: Object.entries(change)
        .filter(([, value]) => value !== undefined)
        .map(([field]) => field)
        .sort(),
    },
  });
  return row!;
}

/**
 * Merge `labelId` into `into`, in the caller's transaction: each issue with
 * the first gains the second (those with both keep the one row they have),
 * the first is deleted with its rows, and the trail says what became of
 * it. Both must be this workspace's; the pair is locked in id order, so two
 * merges of the same pair the other way round wait rather than deadlock.
 */
async function mergeLabel(
  tx: Tx,
  actor: AuditActor,
  { workspaceId, labelId, into }: { workspaceId: string; labelId: string; into: string },
) {
  if (labelId === into) throw ApiError.badRequest('A label cannot merge into itself', 'same_label');
  const pair = await tx
    .select({ id: labels.id, name: labels.name })
    .from(labels)
    .where(and(eq(labels.workspaceId, workspaceId), inArray(labels.id, [labelId, into])))
    .orderBy(asc(labels.id))
    .for('update');
  const from = pair.find((row) => row.id === labelId);
  const kept = pair.find((row) => row.id === into);
  if (!from || !kept) throw ApiError.notFound('Label not found');

  const moved = await tx.execute(sql`
    insert into ${issueLabels} (issue_id, label_id, workspace_id)
    select il.issue_id, ${into}::uuid, il.workspace_id from ${issueLabels} il
    where il.label_id = ${labelId}::uuid and il.workspace_id = ${workspaceId}::uuid
    on conflict do nothing
  `);
  await tx.delete(labels).where(and(eq(labels.id, labelId), eq(labels.workspaceId, workspaceId)));
  const count = Number(moved.count ?? 0);
  const rules = await relabelRules(tx, actor, { workspaceId, from: from.name, to: kept.name });
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'label',
    entityId: labelId,
    eventType: 'label.merged',
    payload: { name: from.name, into: kept.name, intoId: into, issues: count, rules },
  });
  const [label] = await tx.select(LABEL_ROW).from(labels).where(eq(labels.id, into));
  return { label: label!, moved: count };
}

/** Finished work sorts after open work in a label's list. */
const FINISHED = sql`${issues.status} in ${closedStatusList}`;

/**
 * The issues carrying a label, across the workspace's projects: open work
 * first, then the most recently changed, up to LABEL_ISSUES_SHOWN, with
 * how many there are in all.
 */
async function issuesWithLabel(
  db: Database,
  workspaceId: string,
  labelId: string,
  viewerId: string,
) {
  // The issue's own workspace is checked too, not only the label row's,
  // and its board: a private one the viewer is not on is neither listed nor counted.
  const carrying = and(
    eq(issueLabels.labelId, labelId),
    eq(issueLabels.workspaceId, workspaceId),
    eq(issues.workspaceId, workspaceId),
    boardVisibleTo(viewerId, issues.projectId),
  );
  const [rows, [counted]] = await Promise.all([
    db
      .select({
        id: issues.id,
        key: sql<string>`${projects.key} || '-' || ${issues.number}`,
        title: issues.title,
        status: issues.status,
        projectId: projects.id,
        projectName: projects.name,
      })
      .from(issueLabels)
      .innerJoin(issues, eq(issues.id, issueLabels.issueId))
      .innerJoin(projects, eq(projects.id, issues.projectId))
      .where(carrying)
      .orderBy(asc(FINISHED), desc(issues.updatedAt), asc(issues.id))
      .limit(LABEL_ISSUES_SHOWN),
    db
      .select({ total: count() })
      .from(issueLabels)
      .innerJoin(issues, eq(issues.id, issueLabels.issueId))
      .where(carrying),
  ]);
  return { issues: rows, total: counted?.total ?? 0 };
}

/** Every open page in the workspace reads its labels again: a board's dots, the picker, the Labels page. */
function labelsChanged(db: Database, workspaceId: string, actorId: string) {
  return publishEvent(db, { type: 'label.changed', workspaceId, actorId });
}

export async function labelRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  serve(
    app,
    contracts['labels.list'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { query }) => {
      const { workspaceId } = currentMembership(request);
      const viewerId = currentUser(request).id;
      const rows = await db
        .select({
          ...LABEL_ROW,
          // One index lookup each, on issue_labels_label_idx; an issue on a
          // private board the viewer is not on is not counted.
          issues: sql<number>`(select count(*) from ${issueLabels} il where il.label_id = ${labels}.id and ${issueVisibleTo(viewerId, sql`il.issue_id`)})::int`,
        })
        .from(labels)
        .where(eq(labels.workspaceId, workspaceId))
        .orderBy(asc(labels.name));
      // Only the Labels page asks: the pickers refetch this often.
      if (query.with !== 'rules') return { labels: rows.map((row) => ({ ...row, rules: 0 })) };
      const rules = await rulesNaming(db, workspaceId);
      return {
        labels: rows.map((row) => ({ ...row, rules: rules.get(row.name.toLowerCase()) ?? 0 })),
      };
    },
  );

  serve(
    app,
    contracts['labels.issues'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params: { labelId } }) => {
      const { workspaceId } = currentMembership(request);
      if (!isUuid(labelId)) throw ApiError.notFound('Label not found');
      const [label] = await db
        .select({ id: labels.id })
        .from(labels)
        .where(and(eq(labels.id, labelId), eq(labels.workspaceId, workspaceId)));
      if (!label) throw ApiError.notFound('Label not found');
      return issuesWithLabel(db, workspaceId, labelId, currentUser(request).id);
    },
  );

  serve(
    app,
    contracts['labels.create'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update')] },
    async (request, { body }, reply) => {
      const { workspaceId } = currentMembership(request);
      return withIdempotency(db, request, reply, 201, async () => {
        try {
          const label = await db.transaction(async (tx) => {
            const [row] = await tx
              .insert(labels)
              .values({
                workspaceId,
                name: body.name,
                colour: body.colour,
                description: body.description ?? null,
              })
              .returning(LABEL_ROW);
            await recordAudit(tx, auditActor(request), {
              workspaceId,
              entityType: 'label',
              entityId: row!.id,
              eventType: 'label.created',
              payload: { name: row!.name, colour: row!.colour },
            });
            return row!;
          });
          await labelsChanged(db, workspaceId, currentUser(request).id);
          return shape(contracts['labels.create'], { label });
        } catch (error) {
          return nameTaken(error);
        }
      });
    },
  );

  serve(
    app,
    contracts['labels.update'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update')] },
    async (request, { params: { labelId }, body }, reply) => {
      const { workspaceId } = currentMembership(request);
      if (!isUuid(labelId)) throw ApiError.notFound('Label not found');
      return withIdempotency(db, request, reply, 200, async () => {
        try {
          const label = await db.transaction((tx) =>
            editLabel(tx, auditActor(request), { workspaceId, labelId, change: body }),
          );
          await labelsChanged(db, workspaceId, currentUser(request).id);
          return shape(contracts['labels.update'], { label });
        } catch (error) {
          return nameTaken(error);
        }
      });
    },
  );

  serve(
    app,
    contracts['labels.delete'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update')] },
    async (request, { params: { labelId } }) => {
      const { workspaceId } = currentMembership(request);
      if (!isUuid(labelId)) throw ApiError.notFound('Label not found');
      await db.transaction(async (tx) => {
        const [gone] = await tx
          .delete(labels)
          .where(and(eq(labels.id, labelId), eq(labels.workspaceId, workspaceId)))
          .returning({ name: labels.name });
        if (!gone) throw ApiError.notFound('Label not found');
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'label',
          entityId: labelId,
          eventType: 'label.deleted',
          payload: { name: gone.name },
        });
      });
      await labelsChanged(db, workspaceId, currentUser(request).id);
      return undefined;
    },
  );

  serve(
    app,
    contracts['labels.merge'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update')] },
    async (request, { params: { labelId }, body: { into } }, reply) => {
      const { workspaceId } = currentMembership(request);
      if (!isUuid(labelId)) throw ApiError.notFound('Label not found');
      return withIdempotency(db, request, reply, 200, async () => {
        const merged = await db.transaction((tx) =>
          mergeLabel(tx, auditActor(request), { workspaceId, labelId, into }),
        );
        await labelsChanged(db, workspaceId, currentUser(request).id);
        return shape(contracts['labels.merge'], merged);
      });
    },
  );

  serve(
    app,
    contracts['issues.setLabels'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update')] },
    async (request, { params: { issueId }, body }, reply) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      if (!isUuid(issueId)) throw ApiError.notFound('Issue not found');
      // A private board they are not on: the same as no issue.
      if (!(await mayReadIssue(db, workspaceId, issueId, user.id))) {
        throw ApiError.notFound('Issue not found');
      }
      const wanted = [...new Set(body.labelIds)];

      return withIdempotency(db, request, reply, 200, async () => {
        const result = await db.transaction((tx) =>
          replaceLabels(tx, auditActor(request), { workspaceId, issueId, wanted }),
        );

        await publishEvent(db, {
          type: 'issue.updated',
          workspaceId,
          projectId: result.projectId,
          issueId,
          actorId: user.id,
        });
        return shape(contracts['issues.setLabels'], { labelIds: wanted });
      });
    },
  );
}
