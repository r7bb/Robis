import { randomBytes } from 'node:crypto';
import {
  auditEvents,
  automationRules,
  automationRuns,
  channels,
  type Database,
  issues,
  issueTemplates,
  issueVisibleTo,
  memberNow,
  projectRowVisibleTo,
  projects,
  recordAudit,
  workspaceMembers,
} from '@robis/database';
import {
  AUTOMATION_RULES_MAX,
  type AutomationAction,
  type AutomationBranch,
  type AutomationCondition,
  type AutomationSchedule,
  contracts,
  isUuid,
  type RuleProblem,
  type RuleTrigger,
  ruleProblem,
} from '@robis/shared';
import { and, count, desc, eq, gte, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { setHookToken } from '../automation/incoming.ts';
import { previewRule } from '../automation/preview.ts';
import { nextRunOf } from '../automation/schedule.ts';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/**
 * Managing automation rules (B9): administrators add, change and remove
 * them, each change audited; what a rule does is in its runs and, for
 * every action it took, in the trail under the rule's own name. A rule
 * that listens for incoming webhooks gets a secret address, whose token is
 * shown once, when it is made, and can be made anew or turned off.
 */

const RUNS_SHOWN = 50;
/** Trying a rule reads up to two weeks of the trail, so it is held to a pace. */
const PREVIEWS_PER_MINUTE = 20;
const RECENT_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

type Row = typeof automationRules.$inferSelect;

/** What a rule is, as saved: the fields the shared checks read. */
type Shape = {
  trigger: RuleTrigger;
  conditions: AutomationCondition[];
  action: AutomationAction;
  moreActions: AutomationAction[];
  branches: AutomationBranch[];
  schedule: AutomationSchedule | null;
};

const PROBLEMS: Record<RuleProblem, string> = {
  action_not_for_trigger: 'One of the actions cannot be done for this trigger',
  condition_not_for_trigger: 'One of the conditions cannot be checked for this trigger',
  schedule_missing: 'A scheduled rule needs a schedule',
  schedule_not_for_trigger: 'Only a scheduled rule has a schedule',
  branches_unreachable: 'Branches need the rule to have a condition of its own first',
  otherwise_not_last: 'The branch with no conditions must come last',
  webhook_only_first: 'An outgoing webhook can only be a rule’s first action',
};

async function runCounts(db: Database, workspaceId: string) {
  const since = new Date(Date.now() - RECENT_DAYS * DAY_MS);
  const rows = await db
    .select({ ruleId: automationRuns.ruleId, outcome: automationRuns.outcome, n: count() })
    .from(automationRuns)
    .where(and(eq(automationRuns.workspaceId, workspaceId), gte(automationRuns.at, since)))
    .groupBy(automationRuns.ruleId, automationRuns.outcome);
  return (ruleId: string, outcome: string) =>
    rows.find((row) => row.ruleId === ruleId && row.outcome === outcome)?.n ?? 0;
}

const shapeOf = (row: Row): Shape => ({
  trigger: row.trigger as RuleTrigger,
  conditions: row.conditions as AutomationCondition[],
  action: row.action as AutomationAction,
  moreActions: (row.moreActions ?? []) as AutomationAction[],
  branches: (row.branches ?? []) as AutomationBranch[],
  schedule: (row.schedule ?? null) as AutomationSchedule | null,
});

function wire(row: Row, counted: (ruleId: string, outcome: string) => number) {
  return {
    id: row.id,
    name: row.name,
    ...shapeOf(row),
    nextRunAt: row.trigger === 'schedule' && row.enabled ? row.nextRunAt : null,
    webhookOn: row.trigger === 'webhook.received' && row.hookTokenHash !== null,
    enabled: row.enabled,
    createdAt: row.createdAt,
    runs: {
      applied: counted(row.id, 'applied'),
      unmatched: counted(row.id, 'unmatched'),
      stopped: counted(row.id, 'stopped'),
      failed: counted(row.id, 'failed'),
    },
  };
}

/**
 * A webhook action gets a secret to sign with, made here (never chosen by
 * the client), kept when the rule is changed and the address stays put.
 */
function withSecret(action: AutomationAction, previous?: unknown): AutomationAction {
  if (action.kind !== 'webhook') return action;
  const before = previous as { kind?: string; secret?: string } | undefined;
  const secret =
    before?.kind === 'webhook' && before.secret
      ? before.secret
      : randomBytes(24).toString('base64url');
  return { ...action, secret };
}

/** Whether a board is in the workspace and one this person may read (private boards). */
async function boardFor(db: Database, workspaceId: string, projectId: string, viewerId: string) {
  const [row] = await db
    .select({ one: sql<number>`1` })
    .from(projects)
    .where(
      and(
        eq(projects.id, projectId),
        eq(projects.workspaceId, workspaceId),
        projectRowVisibleTo(viewerId),
      ),
    );
  return row !== undefined;
}

/** Whether a row with this id is in the workspace. */
async function inWorkspace(
  db: Database,
  table: typeof projects | typeof channels | typeof issueTemplates,
  workspaceId: string,
  id: string,
) {
  const [row] = await db
    .select({ one: sql<number>`1` })
    .from(table)
    .where(and(eq(table.id, id), eq(table.workspaceId, workspaceId)));
  return row !== undefined;
}

/** Each thing an action names (a person, a board, a template, a room) must be in the workspace. */
async function checkAction(
  db: Database,
  workspaceId: string,
  action: AutomationAction,
  viewerId: string,
) {
  if (action.kind === 'assign' && action.userId !== null) {
    const [member] = await db
      .select({ userId: workspaceMembers.userId })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, workspaceId),
          eq(workspaceMembers.userId, action.userId),
          memberNow(),
        ),
      );
    if (!member) throw ApiError.badRequest('That person is not in this workspace', 'not_a_member');
  }
  if (action.kind === 'file_issue' || action.kind === 'move_matching') {
    // A private board its maker is not on is no board to them, as everywhere.
    if (!(await boardFor(db, workspaceId, action.projectId, viewerId)))
      throw ApiError.badRequest('That board is not in this workspace', 'not_a_board');
  }
  if (action.kind === 'file_issue' && action.templateId) {
    if (!(await inWorkspace(db, issueTemplates, workspaceId, action.templateId)))
      throw ApiError.badRequest('That template is not in this workspace', 'not_a_template');
  }
  if (action.kind === 'post_to_channel') {
    if (!(await inWorkspace(db, channels, workspaceId, action.channelId)))
      throw ApiError.badRequest('That room is not in this workspace', 'not_a_room');
  }
}

/** The rule as it would be saved: allowed for its trigger, and naming only what is here. */
async function checkShape(db: Database, workspaceId: string, shape: Shape, viewerId: string) {
  const problem = ruleProblem(shape);
  if (problem) throw ApiError.badRequest(PROBLEMS[problem], problem);
  const actions = [shape.action, ...shape.moreActions, ...shape.branches.flatMap((b) => b.actions)];
  for (const action of actions) await checkAction(db, workspaceId, action, viewerId);
}

async function ruleIn(db: Database, workspaceId: string, ruleId: string): Promise<Row> {
  if (!isUuid(ruleId)) throw ApiError.notFound('Rule not found');
  const [row] = await db
    .select()
    .from(automationRules)
    .where(and(eq(automationRules.id, ruleId), eq(automationRules.workspaceId, workspaceId)));
  if (!row) throw ApiError.notFound('Rule not found');
  return row;
}

/** When a scheduled rule runs next, from now: null for one that is off or not scheduled. */
const nextRun = (shape: Shape, enabled: boolean) =>
  shape.trigger === 'schedule' && enabled ? nextRunOf(shape.schedule, new Date()) : null;

function runsRoute(app: FastifyInstance, db: Database, guard: object) {
  serve(app, contracts['automations.runs'], guard, async (request, { params }) => {
    const { workspaceId } = currentMembership(request);
    const viewerId = currentUser(request).id;
    await ruleIn(db, workspaceId, params.ruleId);
    const runs = await db
      .select({
        id: automationRuns.id,
        eventId: automationRuns.eventId,
        runKey: automationRuns.runKey,
        depth: automationRuns.depth,
        branch: automationRuns.branch,
        outcome: automationRuns.outcome,
        note: automationRuns.note,
        at: automationRuns.at,
        issueId: issues.id,
        projectKey: projects.key,
        number: issues.number,
        title: issues.title,
      })
      .from(automationRuns)
      .leftJoin(
        auditEvents,
        and(eq(auditEvents.id, automationRuns.eventId), eq(auditEvents.workspaceId, workspaceId)),
      )
      .leftJoin(
        issues,
        and(
          eq(issues.id, sql`coalesce(${automationRuns.issueId}, ${auditEvents.entityId})`),
          eq(issues.workspaceId, workspaceId),
          // An issue on a private board the reader is not on is not named.
          issueVisibleTo(viewerId, issues.id),
        ),
      )
      .leftJoin(projects, eq(projects.id, issues.projectId))
      .where(eq(automationRuns.ruleId, params.ruleId))
      .orderBy(desc(automationRuns.at), desc(automationRuns.id))
      .limit(RUNS_SHOWN);
    return {
      runs: runs.map(({ issueId, projectKey, number, title, runKey, ...run }) => ({
        ...run,
        source: (run.eventId
          ? 'event'
          : runKey?.startsWith('schedule:')
            ? 'schedule'
            : 'webhook') as 'event' | 'schedule' | 'webhook',
        outcome: run.outcome as 'applied' | 'unmatched' | 'own_change' | 'stopped' | 'failed',
        issue:
          issueId && projectKey && title !== null
            ? { id: issueId, key: `${projectKey}-${number}`, title }
            : null,
      })),
    };
  });
}

function hookRoutes(app: FastifyInstance, db: Database, guard: object) {
  serve(app, contracts['automations.rotateHook'], guard, async (request, { params }) => {
    const { workspaceId } = currentMembership(request);
    const rule = await ruleIn(db, workspaceId, params.ruleId);
    if (rule.trigger !== 'webhook.received') {
      throw ApiError.badRequest('Only a rule for incoming webhooks has an address', 'not_a_hook');
    }
    const token = await db.transaction(async (tx) => {
      const made = await setHookToken(tx, rule, true);
      await recordAudit(tx, auditActor(request), {
        workspaceId,
        entityType: 'automation',
        entityId: rule.id,
        eventType: 'automation.hook_rotated',
        payload: { name: rule.name },
      });
      return made!;
    });
    return { token };
  });

  serve(app, contracts['automations.revokeHook'], guard, async (request, { params }) => {
    const { workspaceId } = currentMembership(request);
    const rule = await ruleIn(db, workspaceId, params.ruleId);
    await db.transaction(async (tx) => {
      await setHookToken(tx, rule, false);
      await recordAudit(tx, auditActor(request), {
        workspaceId,
        entityType: 'automation',
        entityId: rule.id,
        eventType: 'automation.hook_revoked',
        payload: { name: rule.name },
      });
    });
    return undefined;
  });
}

export async function automationRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const guard = { preHandler: [requireAuth, requireMembership(db, 'automation:manage')] };
  const writes = {
    preHandler: [
      ...guard.preHandler,
      rateLimit({ name: 'automation-writes', limit: 60, windowMs: 60_000 }),
    ],
  };

  serve(app, contracts['automations.list'], guard, async (request) => {
    const { workspaceId } = currentMembership(request);
    const rows = await db
      .select()
      .from(automationRules)
      .where(eq(automationRules.workspaceId, workspaceId))
      .orderBy(desc(automationRules.createdAt));
    const counted = await runCounts(db, workspaceId);
    return { rules: rows.map((row) => wire(row, counted)) };
  });

  serve(app, contracts['automations.create'], writes, async (request, { body }) => {
    const { workspaceId } = currentMembership(request);
    const actor = auditActor(request);
    await checkShape(db, workspaceId, body, currentUser(request).id);
    const hook = body.trigger === 'webhook.received';
    const created = await db.transaction(async (tx) => {
      const [{ n }] = (await tx
        .select({ n: count() })
        .from(automationRules)
        .where(eq(automationRules.workspaceId, workspaceId))) as [{ n: number }];
      if (n >= AUTOMATION_RULES_MAX) {
        throw ApiError.conflict(
          `A workspace keeps at most ${AUTOMATION_RULES_MAX} rules`,
          'too_many_rules',
        );
      }
      const [row] = await tx
        .insert(automationRules)
        .values({
          workspaceId,
          ...body,
          action: withSecret(body.action),
          nextRunAt: nextRun(body, body.enabled),
          createdBy: actor.id,
        })
        .returning();
      const token = hook ? await setHookToken(tx, row!, true) : null;
      await recordAudit(tx, actor, {
        workspaceId,
        entityType: 'automation',
        entityId: row!.id,
        eventType: 'automation.created',
        payload: { name: row!.name, trigger: row!.trigger, action: body.action.kind },
      });
      return { row: { ...row!, hookTokenHash: token ? 'set' : null }, token };
    });
    return { rule: wire(created.row, () => 0), webhookToken: created.token };
  });

  serve(app, contracts['automations.update'], writes, async (request, { params, body }) => {
    const { workspaceId } = currentMembership(request);
    const existing = await ruleIn(db, workspaceId, params.ruleId);
    const before = shapeOf(existing);
    const trigger = body.trigger ?? before.trigger;
    const shape: Shape = {
      trigger,
      conditions: body.conditions ?? before.conditions,
      action: body.action ?? before.action,
      moreActions: body.moreActions ?? before.moreActions,
      branches: body.branches ?? before.branches,
      // Moved off a schedule, a rule keeps none.
      schedule:
        body.schedule !== undefined
          ? body.schedule
          : trigger === 'schedule'
            ? before.schedule
            : null,
    };
    await checkShape(db, workspaceId, shape, currentUser(request).id);
    const enabled = body.enabled ?? existing.enabled;
    const hook = shape.trigger === 'webhook.received';
    // A schedule changed, or turned back on, runs next from now.
    const rescheduled =
      body.schedule !== undefined || body.trigger !== undefined || (enabled && !existing.enabled);
    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(automationRules)
        .set({
          ...body,
          schedule: shape.schedule,
          ...(body.action ? { action: withSecret(body.action, existing.action) } : {}),
          ...(rescheduled || !enabled ? { nextRunAt: nextRun(shape, enabled) } : {}),
          ...(hook ? {} : { hookTokenHash: null }),
          updatedAt: new Date(),
        })
        .where(
          and(eq(automationRules.id, params.ruleId), eq(automationRules.workspaceId, workspaceId)),
        )
        .returning();
      // Changed to listen for webhooks: an address of its own, shown this once.
      // A rule already listening keeps its address, or the lack of one it was given.
      const becameHook = hook && existing.trigger !== 'webhook.received';
      const token = becameHook ? await setHookToken(tx, row!, true) : null;
      await recordAudit(tx, auditActor(request), {
        workspaceId,
        entityType: 'automation',
        entityId: params.ruleId,
        eventType: 'automation.updated',
        payload: { name: row!.name, fields: Object.keys(body) },
      });
      return { row: token ? { ...row!, hookTokenHash: 'set' } : row!, token };
    });
    return {
      rule: wire(updated.row, await runCounts(db, workspaceId)),
      webhookToken: updated.token,
    };
  });

  serve(app, contracts['automations.delete'], writes, async (request, { params }) => {
    const { workspaceId } = currentMembership(request);
    const rule = await ruleIn(db, workspaceId, params.ruleId);
    await db.transaction(async (tx) => {
      await tx
        .delete(automationRules)
        .where(and(eq(automationRules.id, rule.id), eq(automationRules.workspaceId, workspaceId)));
      await recordAudit(tx, auditActor(request), {
        workspaceId,
        entityType: 'automation',
        entityId: rule.id,
        eventType: 'automation.deleted',
        payload: { name: rule.name },
      });
    });
    return undefined;
  });

  const previewGuard = {
    preHandler: [
      ...guard.preHandler,
      rateLimit({ name: 'automation-previews', limit: PREVIEWS_PER_MINUTE, windowMs: 60_000 }),
    ],
  };
  serve(app, contracts['automations.preview'], previewGuard, async (request, { body }) => {
    const { workspaceId } = currentMembership(request);
    return previewRule(db, workspaceId, body, currentUser(request).id);
  });

  runsRoute(app, db, guard);
  hookRoutes(app, db, writes);
}
