import {
  type AuditActor,
  agentRuns,
  type Executor,
  recordAudit,
  type Tx,
  users,
  workflowProposals,
  workflowProviderCalls,
  workflows,
  workspaces,
} from '@robis/database';
import {
  AUTO_PAUSE,
  canonicalZone,
  WORKFLOW_CATALOGUE,
  WORKFLOW_KEYS,
  type WorkflowKey,
  type WorkflowView,
} from '@robis/shared';
import { and, eq, gte, isNotNull, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { addAgentMember } from '../routes/agents.ts';

/**
 * The fixed catalogue of agent workflows as a workspace has them (slice
 * 2): each runs as its own agent member, made the first time an admin
 * turns it on; each can be paused, and all at once; a workflow whose
 * proposals were mostly declined over thirty days pauses itself.
 */

const DAY_MS = 86_400_000;
const SYSTEM: AuditActor = { id: null, kind: 'system' };

type Row = typeof workflows.$inferSelect;

/** The one workflow a language model may reword: the weekly update, its draft's text. */
const REWORDABLE: WorkflowKey = 'weekly_update';

const startOfDay = (now: Date) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
const startOfMonth = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

/** The workspace's row for one workflow, if it was ever turned on. */
async function rowOf(db: Executor, workspaceId: string, key: WorkflowKey) {
  const [row] = await db
    .select()
    .from(workflows)
    .where(and(eq(workflows.workspaceId, workspaceId), eq(workflows.key, key)));
  return row ?? null;
}

/** Whether every workflow here is paused at once. */
async function allPaused(db: Executor, workspaceId: string): Promise<boolean> {
  const [row] = await db
    .select({ paused: workspaces.workflowsPaused })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  return row?.paused ?? false;
}

/** Each workflow's proposals over thirty days, by how they ended, and its runs this month. */
async function countsOf(db: Executor, workspaceId: string, now: Date) {
  const since = new Date(now.getTime() - AUTO_PAUSE.days * DAY_MS);
  // now() rather than a parameter: the same text in the select and the group by.
  const lapsed = sql<string>`case when ${workflowProposals.status} = 'pending' and ${workflowProposals.expiresAt} <= now() then 'expired' else ${workflowProposals.status} end`;
  const [proposals, runs, calls] = await Promise.all([
    db
      .select({
        workflow: workflowProposals.workflow,
        status: lapsed,
        n: sql<number>`count(*)::int`,
      })
      .from(workflowProposals)
      .where(
        and(
          eq(workflowProposals.workspaceId, workspaceId),
          isNotNull(workflowProposals.workflow),
          gte(workflowProposals.createdAt, since),
        ),
      )
      .groupBy(workflowProposals.workflow, lapsed),
    db
      .select({ source: agentRuns.source, n: sql<number>`count(*)::int` })
      .from(agentRuns)
      .where(
        and(
          eq(agentRuns.workspaceId, workspaceId),
          sql`${agentRuns.source} like 'workflow:%'`,
          gte(agentRuns.startedAt, startOfMonth(now)),
        ),
      )
      .groupBy(agentRuns.source),
    db
      .select({ key: workflowProviderCalls.workflowKey, n: sql<number>`count(*)::int` })
      .from(workflowProviderCalls)
      .where(
        and(
          eq(workflowProviderCalls.workspaceId, workspaceId),
          gte(workflowProviderCalls.createdAt, startOfMonth(now)),
        ),
      )
      .groupBy(workflowProviderCalls.workflowKey),
  ]);
  return { proposals, runs, calls };
}

/** One workflow's proposals by how they ended. */
function tallyOf(proposals: Awaited<ReturnType<typeof countsOf>>['proposals'], key: WorkflowKey) {
  const tally = { approved: 0, declined: 0, expired: 0, pending: 0 };
  for (const entry of proposals) {
    if (entry.workflow === key && entry.status in tally) {
      tally[entry.status as keyof typeof tally] += entry.n;
    }
  }
  return tally;
}

/**
 * The catalogue as this workspace has it, every workflow listed whether
 * ever turned on or not; `providerReady` says whether this server has a
 * language model to reword with at all.
 */
export async function listWorkflows(
  db: Executor,
  workspaceId: string,
  options: { providerReady: boolean; now?: Date },
) {
  const now = options.now ?? new Date();
  const [rows, paused, counts] = await Promise.all([
    db
      .select({ row: workflows, agentName: users.name })
      .from(workflows)
      .leftJoin(users, eq(users.id, workflows.agentId))
      .where(eq(workflows.workspaceId, workspaceId)),
    allPaused(db, workspaceId),
    countsOf(db, workspaceId, now),
  ]);
  const list: WorkflowView[] = WORKFLOW_KEYS.map((key) => {
    const found = rows.find(({ row }) => row.key === key);
    const row = found?.row;
    const tally = tallyOf(counts.proposals, key);
    return {
      key,
      name: WORKFLOW_CATALOGUE[key].name,
      sentence: WORKFLOW_CATALOGUE[key].sentence,
      enabled: row?.enabled ?? false,
      pausedAt: row?.pausedAt ?? null,
      pauseNote: row?.pauseNote ?? null,
      agent: row?.agentId && found?.agentName ? { id: row.agentId, name: found.agentName } : null,
      directPriority: row?.directPriority ?? false,
      directLabels: row?.directLabels ?? false,
      directWrites: WORKFLOW_CATALOGUE[key].directWrites,
      proposals: tally,
      runsThisMonth: counts.runs.find((run) => run.source === `workflow:${key}`)?.n ?? 0,
      zone: row?.zone ?? null,
      rewordable: key === REWORDABLE,
      reword: row?.reword ?? false,
      providerCallsThisMonth: counts.calls.find((call) => call.key === key)?.n ?? 0,
    };
  });
  return { allPaused: paused, providerReady: options.providerReady, workflows: list };
}

/**
 * The workflow this agent runs here, if it runs one, and whether it may
 * act now: on, not paused, and the workspace's workflows not all paused.
 */
export async function workflowOfAgent(db: Executor, workspaceId: string, agentId: string) {
  const [row] = await db
    .select({ row: workflows, allPaused: workspaces.workflowsPaused })
    .from(workflows)
    .innerJoin(workspaces, eq(workspaces.id, workflows.workspaceId))
    .where(and(eq(workflows.workspaceId, workspaceId), eq(workflows.agentId, agentId)));
  if (!row) return null;
  return { ...row.row, active: row.row.enabled && !row.row.pausedAt && !row.allPaused };
}

/** The agent member a workflow runs as, when it may act now; null otherwise. */
export async function activeAgentOf(db: Executor, workspaceId: string, key: WorkflowKey) {
  const [row] = await db
    .select({ row: workflows, allPaused: workspaces.workflowsPaused })
    .from(workflows)
    .innerJoin(workspaces, eq(workspaces.id, workflows.workspaceId))
    .where(and(eq(workflows.workspaceId, workspaceId), eq(workflows.key, key)));
  if (!row?.row.agentId || !row.row.enabled || row.row.pausedAt || row.allPaused) return null;
  return row.row.agentId;
}

/** Proposals this workspace's workflows made today (UTC), for the day's bound. */
export async function proposalsToday(db: Executor, workspaceId: string, now: Date) {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(workflowProposals)
    .where(
      and(
        eq(workflowProposals.workspaceId, workspaceId),
        isNotNull(workflowProposals.workflow),
        gte(workflowProposals.createdAt, startOfDay(now)),
      ),
    );
  return row?.n ?? 0;
}

/**
 * After a decline: pause the workflow if most of its answered proposals
 * over thirty days were declined, with a note saying so. Returns whether
 * it paused now.
 */
export async function pauseIfMostlyDeclined(
  tx: Tx,
  workspaceId: string,
  key: WorkflowKey,
  now: Date,
): Promise<boolean> {
  const since = new Date(now.getTime() - AUTO_PAUSE.days * DAY_MS);
  const [tally] = await tx
    .select({
      declined: sql<number>`count(*) filter (where ${workflowProposals.status} = 'declined')::int`,
      answered: sql<number>`count(*)::int`,
    })
    .from(workflowProposals)
    .where(
      and(
        eq(workflowProposals.workspaceId, workspaceId),
        eq(workflowProposals.workflow, key),
        sql`${workflowProposals.status} in ('approved', 'declined')`,
        gte(workflowProposals.decidedAt, since),
      ),
    );
  const { declined = 0, answered = 0 } = tally ?? {};
  if (answered < AUTO_PAUSE.minAnswered || declined * 2 <= answered) return false;
  const note = `Paused itself: ${declined} of the ${answered} proposals answered in the last thirty days were declined.`;
  const paused = await tx
    .update(workflows)
    .set({ pausedAt: now, pauseNote: note, updatedAt: now })
    .where(
      and(
        eq(workflows.workspaceId, workspaceId),
        eq(workflows.key, key),
        sql`${workflows.pausedAt} is null`,
      ),
    )
    .returning({ id: workflows.id });
  if (paused.length === 0) return false;
  await recordAudit(tx, SYSTEM, {
    workspaceId,
    entityType: 'workflow',
    entityId: paused[0]!.id,
    eventType: 'workflow.paused',
    payload: { key, declined, answered, auto: true },
  });
  return true;
}

export type WorkflowChange = {
  enabled?: boolean;
  paused?: boolean;
  directPriority?: boolean;
  directLabels?: boolean;
  zone?: string;
  reword?: boolean;
};

/** A change this workflow cannot take: direct writes, a zone or rewording it has none of. */
function refuseMisfit(key: WorkflowKey, change: WorkflowChange) {
  const direct = change.directPriority !== undefined || change.directLabels !== undefined;
  if (direct && !WORKFLOW_CATALOGUE[key].directWrites) {
    throw ApiError.badRequest('This workflow writes nothing directly', 'no_direct_writes');
  }
  if (change.zone !== undefined && key !== 'weekly_update') {
    throw ApiError.badRequest('Only the weekly update keeps a time zone', 'no_zone');
  }
  if (change.reword !== undefined && key !== REWORDABLE) {
    throw ApiError.badRequest('Only the weekly update can be reworded', 'no_reword');
  }
}

/** The row, made the first time a workflow is touched; no agent yet. */
async function ensureRow(tx: Tx, workspaceId: string, key: WorkflowKey, existing: Row | null) {
  if (existing) return existing;
  const [made] = await tx.insert(workflows).values({ workspaceId, key }).returning();
  return made!;
}

/** Its agent member, added the first time it is turned on: member at most, as the matrix bounds it. */
async function withAgent(tx: Tx, row: Row): Promise<Row> {
  if (row.agentId) return row;
  const { agent } = await addAgentMember(tx, {
    workspaceId: row.workspaceId,
    name: WORKFLOW_CATALOGUE[row.key].agentName,
    role: 'MEMBER',
  });
  const [updated] = await tx
    .update(workflows)
    .set({ agentId: agent.id, updatedAt: new Date() })
    .where(eq(workflows.id, row.id))
    .returning();
  return updated!;
}

/**
 * An admin's change to one workflow, in the caller's transaction and the
 * trail. Turning it on the first time adds its agent member. Direct writes
 * are refused for a workflow that has none to allow. Returns whether an
 * agent was added, so the caller can tell the member lists.
 */
export async function changeWorkflow(
  tx: Tx,
  actor: AuditActor & { name: string },
  input: { workspaceId: string; key: WorkflowKey; change: WorkflowChange },
  now: Date = new Date(),
): Promise<{ agentAdded: boolean }> {
  const { workspaceId, key, change } = input;
  refuseMisfit(key, change);
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`workflow:${workspaceId}:${key}`}))`,
  );
  const made = await ensureRow(tx, workspaceId, key, await rowOf(tx, workspaceId, key));
  const row = change.enabled === true ? await withAgent(tx, made) : made;
  const agentAdded = row.agentId !== made.agentId;

  const set: Partial<Row> = { updatedAt: now };
  if (change.enabled !== undefined) set.enabled = change.enabled;
  if (change.directPriority !== undefined) set.directPriority = change.directPriority;
  if (change.directLabels !== undefined) set.directLabels = change.directLabels;
  if (change.zone !== undefined) set.zone = canonicalZone(change.zone);
  if (change.reword !== undefined) set.reword = change.reword;
  if (change.paused === true && !row.pausedAt) {
    set.pausedAt = now;
    set.pauseNote = `Paused by ${actor.name}.`;
  }
  if (change.paused === false) {
    set.pausedAt = null;
    set.pauseNote = null;
  }
  await tx.update(workflows).set(set).where(eq(workflows.id, row.id));
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'workflow',
    entityId: row.id,
    eventType: 'workflow.changed',
    payload: { key, ...change, agentAdded },
  });
  return { agentAdded };
}

/** Pause every workflow here at once, or let them run again. */
export async function setAllPaused(
  tx: Tx,
  actor: AuditActor,
  workspaceId: string,
  paused: boolean,
) {
  await tx
    .update(workspaces)
    .set({ workflowsPaused: paused, updatedAt: new Date() })
    .where(eq(workspaces.id, workspaceId));
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'workspace',
    entityId: workspaceId,
    eventType: paused ? 'workflow.all_paused' : 'workflow.all_resumed',
    payload: {},
  });
}
