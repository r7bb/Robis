import {
  AUTOMATION_JOB,
  type AutomationJob,
  auditEvents,
  automationRules,
  type Database,
  documents,
  issueLabels,
  issues,
  labels,
  projects,
} from '@robis/database';
import {
  AUTOMATION_MAX_DEPTH,
  type AutomationAction,
  type AutomationBranch,
  type AutomationCondition,
  chooseBranch,
  type RulePlan,
  type RuleSubject,
} from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import { type Issue, type Rule, type RunContext, ruleMayReach } from './actions.ts';
import { type Decision, runOnce } from './run.ts';

/**
 * Running automation rules (B9) for one audit event: a change to an issue,
 * or to a document. For each enabled rule listening to the trigger, one
 * outcome is decided and recorded, with the actions in the same
 * transaction, under a unique (rule, event) row: a job retried after it
 * applied finds the row and does nothing again.
 *
 * Outcomes: `own_change` (the event was this rule's own doing, so it never
 * triggers itself), `stopped` (a chain of rules reached the depth limit),
 * `unmatched` (no condition or branch held), `applied` (with which branch
 * ran), or `failed` (an action could not be done, with why in the note).
 */

export type { Issue };
export { AUTOMATION_JOB };

type Event = {
  id: string;
  entityType: string;
  entityId: string;
  actorId: string | null;
  actorKind: string;
  payload: string;
};

async function issueOf(db: Database, workspaceId: string, issueId: string): Promise<Issue | null> {
  const [row] = await db
    .select({
      id: issues.id,
      projectId: issues.projectId,
      projectKey: projects.key,
      number: issues.number,
      title: issues.title,
      status: issues.status,
      priority: issues.priority,
      assigneeId: issues.assigneeId,
      createdBy: issues.createdBy,
    })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(and(eq(issues.id, issueId), eq(issues.workspaceId, workspaceId)));
  if (!row) return null;
  const names = await db
    .select({ name: labels.name })
    .from(issueLabels)
    .innerJoin(labels, eq(labels.id, issueLabels.labelId))
    .where(and(eq(issueLabels.issueId, issueId), eq(issueLabels.workspaceId, workspaceId)));
  const { projectKey, number, ...rest } = row;
  return { ...rest, key: `${projectKey}-${number}`, labels: names.map((l) => l.name) };
}

/** A document as a condition sees it: by its title alone; with the board it is on. */
async function documentSubject(
  db: Database,
  workspaceId: string,
  documentId: string,
): Promise<{ subject: RuleSubject; projectId: string | null } | null> {
  const [doc] = await db
    .select({ title: documents.title, projectId: documents.projectId })
    .from(documents)
    .where(and(eq(documents.id, documentId), eq(documents.workspaceId, workspaceId)));
  if (!doc) return null;
  const subject = { title: doc.title, status: '', priority: '', assigneeId: null, labels: [] };
  return { subject, projectId: doc.projectId };
}

/** A rule's stored plan, as the shared judge reads it. */
export function planOf(rule: Rule): RulePlan {
  return {
    conditions: rule.conditions as AutomationCondition[],
    action: rule.action as AutomationAction,
    moreActions: (rule.moreActions ?? []) as AutomationAction[],
    branches: (rule.branches ?? []) as AutomationBranch[],
  };
}

/** Why a rule does not act on this event, or null when it may. */
function holdBack(rule: Rule, event: Event, job: AutomationJob): Decision | null {
  if (event.actorKind === 'rule' && event.actorId === rule.id) {
    return {
      outcome: 'own_change',
      note: 'This rule made the change, so it does not act on it.',
    };
  }
  if (job.depth >= AUTOMATION_MAX_DEPTH) {
    return {
      outcome: 'stopped',
      note: `A chain of rules stopped here, ${AUTOMATION_MAX_DEPTH} rules deep, so rules cannot set each other off for ever.`,
    };
  }
  return null;
}

function decide(
  rule: Rule,
  event: Event,
  job: AutomationJob,
  subject: RuleSubject,
  added: string[] | null,
): Decision {
  const held = holdBack(rule, event, job);
  if (held) return held;
  const chosen = chooseBranch(planOf(rule), subject, added);
  return chosen
    ? { outcome: 'applied', branch: chosen.branch, actions: chosen.actions }
    : { outcome: 'unmatched', note: null };
}

function addedOf(job: AutomationJob, event: Event): string[] | null {
  if (job.trigger !== 'issue.label_added') return null;
  try {
    return (JSON.parse(event.payload) as { added?: string[] }).added ?? [];
  } catch {
    return [];
  }
}

/** Every listening rule's turn at one event. */
export async function evaluateAutomation(db: Database, job: AutomationJob): Promise<void> {
  const [event] = await db
    .select({
      id: auditEvents.id,
      entityType: auditEvents.entityType,
      entityId: auditEvents.entityId,
      actorId: auditEvents.actorId,
      actorKind: auditEvents.actorKind,
      payload: auditEvents.payload,
    })
    .from(auditEvents)
    .where(and(eq(auditEvents.id, job.eventId), eq(auditEvents.workspaceId, job.workspaceId)));
  if (!event) return;
  const rules = await db
    .select()
    .from(automationRules)
    .where(
      and(
        eq(automationRules.workspaceId, job.workspaceId),
        eq(automationRules.trigger, job.trigger),
        eq(automationRules.enabled, true),
      ),
    );
  if (rules.length === 0) return;
  const issue =
    event.entityType === 'issue' ? await issueOf(db, job.workspaceId, event.entityId) : null;
  const doc =
    !issue && event.entityType === 'document'
      ? await documentSubject(db, job.workspaceId, event.entityId)
      : null;
  const subject: RuleSubject | null = issue ?? doc?.subject ?? null;
  if (!subject) return;
  const boardId = issue ? issue.projectId : (doc?.projectId ?? null);
  const added = addedOf(job, event);
  for (const rule of rules) {
    // A rule acts for its maker: a change on a private board they are not on is not its to see.
    if (!(await ruleMayReach(db, rule, boardId))) continue;
    const ctx: RunContext = {
      rule,
      depth: job.depth,
      eventId: event.id,
      runKey: event.id,
      trigger: job.trigger,
      issue,
      payload: null,
    };
    await runOnce(db, ctx, decide(rule, event, job, subject, added));
  }
}
