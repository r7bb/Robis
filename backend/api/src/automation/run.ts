import { randomUUID } from 'node:crypto';
import { automationRuns, type Executor } from '@robis/database';
import type { AutomationAction } from '@robis/shared';
import { eq } from 'drizzle-orm';
import { applyActions, type Done, publishChanges, type RunContext } from './actions.ts';

/**
 * One run of one rule, recorded once (B9). The run's row goes in first,
 * under its unique (rule, event) or (rule, run key), in the transaction
 * that does the actions: a retried job, a restarted API or a webhook sent
 * twice with the same key finds the row and does nothing again. When an
 * action cannot be done the rest are undone with it, and the run is
 * recorded as failed with the reason.
 */

export type Decision =
  | { outcome: 'own_change' | 'stopped' | 'unmatched'; note: string | null }
  | { outcome: 'applied'; branch: number; actions: AutomationAction[] };

export type RunResult = {
  outcome: 'applied' | 'unmatched' | 'own_change' | 'stopped' | 'failed' | 'duplicate';
  done: Done | null;
};

/** The row, or null when this run is already recorded. */
async function insertRun(
  exec: Executor,
  ctx: RunContext,
  outcome: string,
  note: string | null,
  branch: number | null,
): Promise<number | null> {
  const inserted = await exec
    .insert(automationRuns)
    .values({
      ruleId: ctx.rule.id,
      workspaceId: ctx.rule.workspaceId,
      eventId: ctx.eventId,
      runKey: ctx.eventId ? null : ctx.runKey,
      depth: ctx.depth,
      branch,
      outcome,
      note,
    })
    .onConflictDoNothing()
    .returning({ id: automationRuns.id });
  return inserted[0]?.id ?? null;
}

/** A Postgres error's code is five capitals and digits; its message may quote values. */
const SQLSTATE = /^[0-9A-Z]{5}$/;

/** Why it failed, as the runs may keep it: never a database error's own words. */
function reasonOf(error: unknown): string {
  if (!(error instanceof Error)) return 'The action could not be done.';
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' && SQLSTATE.test(code)
    ? 'The action could not be done.'
    : error.message;
}

/**
 * Record the decision and, when the rule applies, do its actions. `exec`
 * is the database, or a transaction the caller holds (a scheduled run,
 * which moves the rule on in the same commit): the attempt is then a
 * savepoint inside it.
 */
export async function runOnce(
  exec: Executor,
  ctx: RunContext,
  decision: Decision,
): Promise<RunResult> {
  const branch = decision.outcome === 'applied' ? decision.branch : null;
  try {
    const result = await exec.transaction(async (tx): Promise<RunResult> => {
      const note = decision.outcome === 'applied' ? null : decision.note;
      const id = await insertRun(tx, ctx, decision.outcome, note, branch);
      if (id === null) return { outcome: 'duplicate', done: null };
      if (decision.outcome !== 'applied') return { outcome: decision.outcome, done: null };
      const done = await applyActions(tx, ctx, decision.actions);
      if (done.notes.length > 0 || done.issueId) {
        await tx
          .update(automationRuns)
          .set({ note: done.notes.join(' ') || null, issueId: done.issueId })
          .where(eq(automationRuns.id, id));
      }
      return { outcome: 'applied', done };
    });
    if (result.done) await publishChanges(exec, ctx, result.done.changes);
    return result;
  } catch (error) {
    const recorded = ctx.retryable
      ? { ...ctx, runKey: `${ctx.runKey}:failed:${randomUUID()}` }
      : ctx;
    const id = await insertRun(exec, recorded, 'failed', reasonOf(error), branch);
    return { outcome: id === null ? 'duplicate' : 'failed', done: null };
  }
}
