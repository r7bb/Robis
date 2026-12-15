import { issueAgentToken, revokeAgentToken } from '@robis/auth';
import { agentRuns, type Database, workflows, workspaces } from '@robis/database';
import { WORKFLOW_LIMITS, type WorkflowKey } from '@robis/shared';
import { log } from '@robis/telemetry/log';
import { and, eq, gte, sql } from 'drizzle-orm';
import { callTool } from '../mcp-call.ts';

/**
 * One run of an agent workflow (slice 2), as the triage agent's runs are:
 * the workflow's own agent member, a token minted for this run alone, good
 * for five minutes and revoked when the run ends, every write through the
 * MCP server and so through the API's permissions, idempotency ledger and
 * 404 rules. The run is an `agent_runs` row named for the workflow before
 * its first call, so its steps join it exactly. A run that reaches a bound
 * (calls, writes, time) stops and says so in its note; so does a day that
 * reached the workspace's runs.
 */

const RUN_TOKEN_TTL_MS = 5 * 60_000;

export type WorkflowOptions = {
  /** Where the MCP server answers, from inside the stack. */
  mcpUrl: string;
  fetcher?: typeof fetch;
  /** Bounds, for tests; the catalogue's otherwise. */
  limits?: Partial<Record<keyof typeof WORKFLOW_LIMITS, number>>;
};

/** Raised inside a run to stop it, with the note its run keeps. */
export class WorkflowStopped extends Error {}

export type WorkflowRun = {
  workspaceId: string;
  key: WorkflowKey;
  agentId: string;
  /** What an admin let it set at once. */
  direct: { priority: boolean; labels: boolean };
  /** A read through the MCP server, counted against the run's calls. */
  read: (tool: string, args: Record<string, unknown>) => Promise<unknown>;
  /** A write through the MCP server: a call, and one of the run's writes. */
  write: (tool: string, args: Record<string, unknown>) => Promise<unknown>;
  /** Count a write the worker makes itself (a nudge in someone's inbox). */
  wrote: () => void;
};

export type RunOutcome = 'ran' | 'stopped' | 'inactive' | 'capped';

const startOfDay = (now: Date) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

/** The workflow as it stands, if it may run now: on, not paused, with an agent. */
async function activeWorkflow(db: Database, workspaceId: string, key: WorkflowKey) {
  const [row] = await db
    .select({
      agentId: workflows.agentId,
      enabled: workflows.enabled,
      pausedAt: workflows.pausedAt,
      directPriority: workflows.directPriority,
      directLabels: workflows.directLabels,
      allPaused: workspaces.workflowsPaused,
    })
    .from(workflows)
    .innerJoin(workspaces, eq(workspaces.id, workflows.workspaceId))
    .where(and(eq(workflows.workspaceId, workspaceId), eq(workflows.key, key)));
  if (!row?.agentId || !row.enabled || row.pausedAt || row.allPaused) return null;
  return { ...row, agentId: row.agentId };
}

/** How many runs the workspace's workflows have started today. */
async function runsToday(db: Database, workspaceId: string, now: Date) {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(agentRuns)
    .where(
      and(
        eq(agentRuns.workspaceId, workspaceId),
        sql`${agentRuns.source} like 'workflow:%'`,
        sql`${agentRuns.runKey} like 'token:%'`,
        gte(agentRuns.startedAt, startOfDay(now)),
      ),
    );
  return row?.n ?? 0;
}

/** One note a day, however many runs were turned away. */
async function noteCap(
  db: Database,
  input: { workspaceId: string; agentId: string; key: WorkflowKey; cap: number },
  now: Date,
) {
  await db
    .insert(agentRuns)
    .values({
      workspaceId: input.workspaceId,
      agentId: input.agentId,
      source: `workflow:${input.key}`,
      runKey: `cap:${input.key}:${startOfDay(now).toISOString().slice(0, 10)}`,
      startedAt: now,
      lastStepAt: now,
      note: `Stopped: this workspace’s ${input.cap} workflow runs for today are used.`,
    })
    .onConflictDoNothing();
}

/**
 * Run `body` as one run of the workflow, if it may run: refused quietly
 * when it is off or paused, and with a note once the day's runs are used.
 */
export async function runWorkflow(
  db: Database,
  options: WorkflowOptions,
  input: { workspaceId: string; key: WorkflowKey },
  body: (run: WorkflowRun) => Promise<void>,
  now: Date = new Date(),
): Promise<RunOutcome> {
  const limits = { ...WORKFLOW_LIMITS, ...options.limits };
  const { workspaceId, key } = input;
  const source = `workflow:${key}`;
  const workflow = await activeWorkflow(db, workspaceId, key);
  if (!workflow) return 'inactive';
  const { agentId } = workflow;

  const capped = { workspaceId, agentId, key, cap: limits.runsPerDay };
  if ((await runsToday(db, workspaceId, now)) >= limits.runsPerDay) {
    await noteCap(db, capped, now);
    return 'capped';
  }

  const token = await issueAgentToken(db, {
    agentId,
    workspaceId,
    createdBy: agentId,
    label: `${key} run`,
    expiresAt: new Date(now.getTime() + RUN_TOKEN_TTL_MS),
  });
  const runKey = `token:${token.id}`;
  // Named for the workflow before its first call: each step the API records joins this run.
  const [made] = await db
    .insert(agentRuns)
    .values({ workspaceId, agentId, source, runKey, startedAt: now, lastStepAt: now })
    .returning({ id: agentRuns.id });
  // Counted again once this run is in: runs started at the same moment
  // all passed the look above, and those past the bound stand down.
  if ((await runsToday(db, workspaceId, now)) > limits.runsPerDay) {
    await db.delete(agentRuns).where(eq(agentRuns.id, made!.id));
    await revokeAgentToken(db, { tokenId: token.id, agentId, workspaceId });
    await noteCap(db, capped, now);
    return 'capped';
  }

  const endpoint = `${options.mcpUrl}/mcp/${workspaceId}`;
  const fetcher = options.fetcher ?? fetch;
  const deadline = Date.now() + limits.runMs;
  let calls = 0;
  let writes = 0;
  const step = () => {
    calls += 1;
    if (calls > limits.stepsPerRun) {
      throw new WorkflowStopped(`Stopped at its bound of ${limits.stepsPerRun} calls in one run.`);
    }
    if (Date.now() > deadline) {
      throw new WorkflowStopped(
        `Stopped at its bound of ${Math.round(limits.runMs / 1000)} seconds in one run.`,
      );
    }
  };
  const wrote = () => {
    writes += 1;
    if (writes > limits.writesPerRun) {
      throw new WorkflowStopped(
        `Stopped at its bound of ${limits.writesPerRun} writes in one run.`,
      );
    }
  };
  const run: WorkflowRun = {
    workspaceId,
    key,
    agentId,
    direct: { priority: workflow.directPriority, labels: workflow.directLabels },
    read: (tool, args) => {
      step();
      return callTool(fetcher, endpoint, token.secret, tool, args);
    },
    write: (tool, args) => {
      step();
      wrote();
      return callTool(fetcher, endpoint, token.secret, tool, args);
    },
    wrote,
  };

  let note: string | null = null;
  try {
    await body(run);
    return 'ran';
  } catch (error) {
    if (error instanceof WorkflowStopped) {
      note = error.message;
      return 'stopped';
    }
    note = 'Stopped by an error; it will be tried again.';
    throw error;
  } finally {
    if (note) {
      await db
        .update(agentRuns)
        .set({ note })
        .where(eq(agentRuns.id, made!.id))
        .catch((error) => log.error('workflow: could not note the run', { err: error }));
    }
    // Logged rather than thrown, so a failed revoke never hides the run's own
    // error; the token expires within minutes regardless.
    await revokeAgentToken(db, { tokenId: token.id, agentId, workspaceId }).catch((error) =>
      log.error('workflow: could not revoke the run token', { err: error }),
    );
  }
}
