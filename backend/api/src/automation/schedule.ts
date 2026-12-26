import {
  AUTOMATION_SCHEDULE_JOB,
  automationRules,
  type Database,
  enqueue,
  scheduleRecurring,
} from '@robis/database';
import {
  type AutomationAction,
  type AutomationSchedule,
  nextSlotAfter,
  slotRunKey,
} from '@robis/shared';
import { and, asc, eq, lte } from 'drizzle-orm';
import type { RunContext } from './actions.ts';
import { planOf } from './evaluate.ts';
import { runOnce } from './run.ts';

/**
 * Scheduled automation rules: each minute the API looks for those due and
 * runs each once for the moment it was due. The rule is claimed (skipping
 * one another API holds), moved on to its next moment and run in one
 * commit, and the run is recorded under `schedule:<moment>`, so a restart
 * or a second API never runs the same moment twice. A rule whose API was
 * down for several moments runs once, for the one it was waiting on, then
 * carries on from now rather than catching up on every one it missed.
 */

/** How often the API looks: a rule runs within a minute of its time. */
export const SCHEDULE_EVERY_MS = 60_000;
/** How long a rule whose run could not even be recorded waits before it is tried again. */
const RETRY_AFTER_MS = 60 * 60_000;
/** Run at most this many in one look: the rest wait for the next. */
const DUE_PER_LOOK = 50;

/** When a rule runs next after `after`, or null when it has no schedule. */
export function nextRunOf(schedule: unknown, after: Date): Date | null {
  return schedule ? nextSlotAfter(schedule as AutomationSchedule, after) : null;
}

/** Run one due rule for the moment it was due. True when it ran (or failed); false when not due. */
export async function runScheduledRule(db: Database, ruleId: string, now: Date) {
  return db.transaction(async (tx) => {
    const [rule] = await tx
      .select()
      .from(automationRules)
      .where(
        and(
          eq(automationRules.id, ruleId),
          eq(automationRules.trigger, 'schedule'),
          eq(automationRules.enabled, true),
          lte(automationRules.nextRunAt, now),
        ),
      )
      .for('update', { skipLocked: true });
    if (!rule?.nextRunAt || !rule.schedule) return false;
    const slot = rule.nextRunAt;
    const later = slot.getTime() > now.getTime() ? slot : now;
    await tx
      .update(automationRules)
      .set({ nextRunAt: nextRunOf(rule.schedule, later) })
      .where(
        and(eq(automationRules.id, rule.id), eq(automationRules.workspaceId, rule.workspaceId)),
      );
    const ctx: RunContext = {
      rule,
      depth: 0,
      eventId: null,
      runKey: slotRunKey(slot),
      trigger: 'schedule',
      issue: null,
      payload: null,
    };
    const plan = planOf(rule);
    const actions: AutomationAction[] = [plan.action, ...plan.moreActions];
    await runOnce(tx, ctx, { outcome: 'applied', branch: 0, actions });
    return true;
  });
}

/** Run every scheduled rule due now; one that fails is reported and the rest go on. */
export async function runDueSchedules(
  db: Database,
  now: Date = new Date(),
  onFailure: (ruleId: string, error: unknown) => void = () => {},
): Promise<number> {
  const due = await db
    .select({ id: automationRules.id })
    .from(automationRules)
    .where(
      and(
        eq(automationRules.trigger, 'schedule'),
        eq(automationRules.enabled, true),
        lte(automationRules.nextRunAt, now),
      ),
    )
    .orderBy(asc(automationRules.nextRunAt))
    .limit(DUE_PER_LOOK);
  let ran = 0;
  for (const { id } of due) {
    try {
      if (await runScheduledRule(db, id, now)) ran += 1;
    } catch (error) {
      onFailure(id, error);
      // Moved on an hour, so one that keeps failing cannot hold up those behind it.
      await db
        .update(automationRules)
        .set({ nextRunAt: new Date(now.getTime() + RETRY_AFTER_MS) })
        .where(eq(automationRules.id, id))
        .catch((moveError: unknown) => onFailure(id, moveError));
    }
  }
  return ran;
}

/**
 * The job's handler: a look, then the next one queued. A failed look is
 * logged, not thrown: a retried job would queue a second next look, and the
 * chain would split in two.
 */
export function scheduledRulesHandler(
  db: Database,
  log: { error: (fields: object, message: string) => void },
) {
  return async () => {
    try {
      await runDueSchedules(db, new Date(), (ruleId, error) =>
        log.error({ err: error, ruleId }, 'scheduled rules: one failed; the rest went on'),
      );
    } catch (error) {
      log.error({ err: error }, 'scheduled rules: a look failed; trying again at the next');
    }
    await enqueue(db, AUTOMATION_SCHEDULE_JOB, {}, { delayMs: SCHEDULE_EVERY_MS });
  };
}

/** One chain of looks, however often the API restarts. */
export async function scheduleScheduledRules(db: Database) {
  await scheduleRecurring(db, [{ kind: AUTOMATION_SCHEDULE_JOB, delayMs: SCHEDULE_EVERY_MS }]);
}
