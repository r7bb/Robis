import type { AUTOMATION_TRIGGERS } from '@robis/shared';
import { and, eq, lt, sql } from 'drizzle-orm';
import type { Executor } from './index.ts';
import { enqueue } from './queue.ts';
import { automationRules, automationRuns } from './schema.ts';

/**
 * Automation rules (B9): the triggers, and the job that evaluates them.
 * Recording an audit event of a trigger's kind queues the job, in the same
 * transaction, but only when the workspace has an enabled rule listening:
 * most workspaces have none, and their writes pay one indexed lookup.
 * Scheduled rules are run by a look of their own, and incoming webhooks by
 * the route they arrive at; neither comes through here.
 */

/** The job, run by the API's own runner: only the API signs the trail. */
export const AUTOMATION_JOB = 'automation.evaluate';

/**
 * The look, each minute, that runs the scheduled rules that are due. Run by
 * the API, which signs the trail and files issues, never by the worker.
 */
export const AUTOMATION_SCHEDULE_JOB = 'automation.schedule';

/** A rule's outgoing webhook, sent by the worker, which may reach the internet. */
export const AUTOMATION_WEBHOOK_JOB = 'automation.webhook';

export type AutomationWebhookJob = {
  ruleId: string;
  workspaceId: string;
  eventId: string;
  trigger: string;
  issueId: string;
  issueKey: string;
};

export type AutomationTrigger = (typeof AUTOMATION_TRIGGERS)[number];
/** The triggers an audit event sets off: not the clock's, nor a webhook's. */
export type EventTrigger = Exclude<AutomationTrigger, 'schedule' | 'webhook.received'>;

export type AutomationJob = {
  eventId: string;
  workspaceId: string;
  trigger: EventTrigger;
  /** 0 for a person's change; one more than the rule's own, for a rule's. */
  depth: number;
};

/**
 * The trigger an audit event fires, if any. An issue that arrives in triage
 * reaches the board only when accepted, so that is when a rule for new
 * issues sees it: not on arrival, while nobody has decided anything.
 */
export function triggerOf(eventType: string, payload: unknown): EventTrigger | null {
  if (eventType === 'issue.triage_accepted') return 'issue.created';
  if (eventType === 'issue.customer_request_added') return eventType;
  // A document renamed or moved: its words change through the editor, unrecorded.
  if (eventType === 'document.updated' || eventType === 'document.moved') {
    return 'document.changed';
  }
  if (eventType === 'issue.created') {
    return (payload as { triage?: unknown } | null)?.triage === true ? null : eventType;
  }
  if (eventType === 'issue.status_changed') return eventType;
  if (eventType !== 'issue.labels_changed') return null;
  const added = (payload as { added?: unknown } | null)?.added;
  return Array.isArray(added) && added.length > 0 ? 'issue.label_added' : null;
}

export async function queueAutomation(tx: Executor, job: AutomationJob): Promise<void> {
  const [listening] = await tx
    .select({ one: sql<number>`1` })
    .from(automationRules)
    .where(
      and(
        eq(automationRules.workspaceId, job.workspaceId),
        eq(automationRules.trigger, job.trigger),
        eq(automationRules.enabled, true),
      ),
    )
    .limit(1);
  if (listening) await enqueue(tx, AUTOMATION_JOB, job);
}

/** How long a rule's runs are kept: a webhook's deliveries would otherwise pile up for ever. */
export const AUTOMATION_RUNS_KEPT_DAYS = 90;

/** Delete runs older than they are kept, from the worker's daily tidy. */
export async function pruneAutomationRuns(db: Executor, now: Date = new Date()): Promise<void> {
  const before = new Date(now.getTime() - AUTOMATION_RUNS_KEPT_DAYS * 86_400_000);
  await db.delete(automationRuns).where(lt(automationRuns.at, before));
}
