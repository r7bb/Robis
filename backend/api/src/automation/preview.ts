import {
  type AutomationTrigger,
  auditEvents,
  type Database,
  issueLabels,
  issues,
  labels,
  projects,
  triggerOf,
} from '@robis/database';
import {
  AUTOMATION_PREVIEW_DAYS,
  AUTOMATION_PREVIEW_SHOWN,
  type AutomationCondition,
  conditionsHold,
} from '@robis/shared';
import { and, desc, eq, gte, inArray } from 'drizzle-orm';
import type { Issue } from './evaluate.ts';

/**
 * Trying a rule before it is saved: the last two weeks' changes of the kind
 * it listens for, each judged by the same conditions a saved rule uses.
 * Nothing is changed and nothing is recorded. An issue is judged as it is
 * now, except that a status change is judged at the status it moved to,
 * and a label added at the labels added, as the rule would have seen them.
 */

/** At most this many changes are looked at, newest first. */
const PREVIEW_EVENTS_MAX = 500;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The audit events that can fire each trigger. */
const SOURCES: Record<AutomationTrigger, string[]> = {
  'issue.created': ['issue.created', 'issue.triage_accepted'],
  'issue.status_changed': ['issue.status_changed'],
  'issue.label_added': ['issue.labels_changed'],
};

type Fired = { issueId: string; payload: Record<string, unknown> };

function payloadOf(text: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function firedSince(
  db: Database,
  workspaceId: string,
  trigger: AutomationTrigger,
  since: Date,
) {
  const rows = await db
    .select({
      entityId: auditEvents.entityId,
      eventType: auditEvents.eventType,
      payload: auditEvents.payload,
    })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.workspaceId, workspaceId),
        eq(auditEvents.entityType, 'issue'),
        inArray(auditEvents.eventType, SOURCES[trigger]),
        gte(auditEvents.createdAt, since),
      ),
    )
    .orderBy(desc(auditEvents.seq))
    .limit(PREVIEW_EVENTS_MAX + 1);
  const fired: Fired[] = [];
  for (const row of rows.slice(0, PREVIEW_EVENTS_MAX)) {
    const payload = payloadOf(row.payload);
    if (triggerOf(row.eventType, payload) === trigger) {
      fired.push({ issueId: row.entityId, payload });
    }
  }
  return { fired, partial: rows.length > PREVIEW_EVENTS_MAX };
}

/** The issues still in the workspace, as a rule sees them, by id. */
async function issuesByIds(db: Database, workspaceId: string, ids: string[]) {
  if (ids.length === 0) return new Map<string, Issue>();
  const rows = await db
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
    .where(and(eq(issues.workspaceId, workspaceId), inArray(issues.id, ids)));
  // Only for the issues found above, so a label lookup never leaves the workspace.
  const found = rows.map((row) => row.id);
  const named =
    found.length === 0
      ? []
      : await db
          .select({ issueId: issueLabels.issueId, name: labels.name })
          .from(issueLabels)
          .innerJoin(labels, eq(labels.id, issueLabels.labelId))
          .where(inArray(issueLabels.issueId, found));
  const labelsOf = new Map<string, string[]>();
  for (const { issueId, name } of named) {
    labelsOf.set(issueId, [...(labelsOf.get(issueId) ?? []), name]);
  }
  return new Map(
    rows.map(({ projectKey, number, ...rest }) => [
      rest.id,
      { ...rest, key: `${projectKey}-${number}`, labels: labelsOf.get(rest.id) ?? [] },
    ]),
  );
}

function strings(value: unknown): string[] | null {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : null;
}

/** The issue as the rule would have seen it at that change. */
function asSeen(issue: Issue, trigger: AutomationTrigger, payload: Record<string, unknown>): Issue {
  if (trigger !== 'issue.status_changed' || typeof payload.to !== 'string') return issue;
  return { ...issue, status: payload.to };
}

export async function previewRule(
  db: Database,
  workspaceId: string,
  rule: { trigger: AutomationTrigger; conditions: readonly AutomationCondition[] },
  now: Date = new Date(),
) {
  const since = new Date(now.getTime() - AUTOMATION_PREVIEW_DAYS * DAY_MS);
  const { fired, partial } = await firedSince(db, workspaceId, rule.trigger, since);
  const byId = await issuesByIds(db, workspaceId, [...new Set(fired.map((f) => f.issueId))]);
  let matched = 0;
  const shown = new Map<string, { id: string; key: string; title: string }>();
  for (const { issueId, payload } of fired) {
    const issue = byId.get(issueId);
    if (!issue) continue;
    const added = rule.trigger === 'issue.label_added' ? (strings(payload.added) ?? []) : null;
    if (!conditionsHold(rule.conditions, asSeen(issue, rule.trigger, payload), added)) continue;
    matched += 1;
    if (shown.size < AUTOMATION_PREVIEW_SHOWN && !shown.has(issue.id)) {
      shown.set(issue.id, { id: issue.id, key: issue.key, title: issue.title });
    }
  }
  return {
    days: AUTOMATION_PREVIEW_DAYS,
    seen: fired.length,
    matched,
    issues: [...shown.values()],
    partial,
  };
}
