import {
  auditEvents,
  boardVisibleTo,
  channels,
  type Database,
  documents,
  type EventTrigger,
  issueLabels,
  issues,
  labels,
  mayReadIssue,
  projectRowVisibleTo,
  projects,
  triggerOf,
} from '@robis/database';
import {
  AUTOMATION_PREVIEW_DAYS,
  AUTOMATION_PREVIEW_SHOWN,
  type AutomationAction,
  type AutomationBranch,
  type AutomationCondition,
  type AutomationSchedule,
  chooseBranch,
  conditionsHold,
  issueKeyAt,
  nextSlots,
  type RuleSubject,
  type RuleTrigger,
} from '@robis/shared';
import { and, desc, eq, gte, inArray } from 'drizzle-orm';
import { type Issue, issueByKey, matchingOn, templateOf, wordsToFile } from './actions.ts';
import { payloadSubject } from './incoming.ts';

/**
 * Trying a rule before it is saved. For a change to an issue or a
 * document: the last two weeks' changes of the kind it listens for, each
 * judged by the same conditions and branches a saved rule uses. For a
 * schedule: its next few runs, and what the next would do now. For an
 * incoming webhook: which branch a pasted sample would take, and what its
 * actions would do with it. Nothing is changed and nothing is recorded.
 * An issue is judged as it is now, except that a status change is judged
 * at the status it moved to, and a label added at the labels added.
 */

/** At most this many changes are looked at, newest first. */
const PREVIEW_EVENTS_MAX = 500;
/** Next runs shown for a schedule. */
const NEXT_RUNS_SHOWN = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The audit events that can fire each trigger, and what they are about. */
const SOURCES: Record<EventTrigger, { entity: 'issue' | 'document'; events: string[] }> = {
  'issue.created': { entity: 'issue', events: ['issue.created', 'issue.triage_accepted'] },
  'issue.status_changed': { entity: 'issue', events: ['issue.status_changed'] },
  'issue.label_added': { entity: 'issue', events: ['issue.labels_changed'] },
  'issue.customer_request_added': { entity: 'issue', events: ['issue.customer_request_added'] },
  'document.changed': { entity: 'document', events: ['document.updated', 'document.moved'] },
};

type Fired = { entityId: string; payload: Record<string, unknown> };

export type PreviewInput = {
  trigger: RuleTrigger;
  conditions: readonly AutomationCondition[];
  action?: AutomationAction;
  moreActions: readonly AutomationAction[];
  branches: readonly AutomationBranch[];
  schedule: AutomationSchedule | null;
  sample?: string;
};

type IssueRef = { id: string; key: string; title: string };
type Step = {
  kind: string;
  ok: boolean;
  text: string | null;
  count: number | null;
  issues: IssueRef[];
};

function payloadOf(text: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function firedSince(db: Database, workspaceId: string, trigger: EventTrigger, since: Date) {
  const source = SOURCES[trigger];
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
        eq(auditEvents.entityType, source.entity),
        inArray(auditEvents.eventType, source.events),
        gte(auditEvents.createdAt, since),
      ),
    )
    .orderBy(desc(auditEvents.seq))
    .limit(PREVIEW_EVENTS_MAX + 1);
  const fired: Fired[] = [];
  for (const row of rows.slice(0, PREVIEW_EVENTS_MAX)) {
    const payload = payloadOf(row.payload);
    if (triggerOf(row.eventType, payload) === trigger) {
      fired.push({ entityId: row.entityId, payload });
    }
  }
  return { fired, partial: rows.length > PREVIEW_EVENTS_MAX };
}

/** The issues still in the workspace, as a rule sees them, by id. */
async function issuesByIds(db: Database, workspaceId: string, ids: string[], viewerId: string) {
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
    .where(
      and(
        eq(issues.workspaceId, workspaceId),
        inArray(issues.id, ids),
        // An issue on a private board the reader is not on is not shown.
        projectRowVisibleTo(viewerId),
      ),
    );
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

/** The documents still in the workspace, as a condition sees them, by id. */
async function documentsByIds(db: Database, workspaceId: string, ids: string[], viewerId: string) {
  if (ids.length === 0) return new Map<string, RuleSubject>();
  const rows = await db
    .select({ id: documents.id, title: documents.title })
    .from(documents)
    .where(
      and(
        eq(documents.workspaceId, workspaceId),
        inArray(documents.id, ids),
        boardVisibleTo(viewerId, documents.projectId),
      ),
    );
  return new Map(
    rows.map((row) => [
      row.id,
      { title: row.title, status: '', priority: '', assigneeId: null, labels: [] },
    ]),
  );
}

function strings(value: unknown): string[] | null {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : null;
}

/** The issue as the rule would have seen it at that change. */
function asSeen(issue: Issue, trigger: RuleTrigger, payload: Record<string, unknown>): Issue {
  if (trigger !== 'issue.status_changed' || typeof payload.to !== 'string') return issue;
  return { ...issue, status: payload.to };
}

/** Whether the rule's own conditions or any branch's hold. */
function matchesAny(rule: PreviewInput, subject: RuleSubject, added: readonly string[] | null) {
  return (
    conditionsHold(rule.conditions, subject, added) ||
    rule.branches.some((branch) => conditionsHold(branch.conditions, subject, added))
  );
}

const empty = (days: number) => ({
  days,
  seen: 0,
  matched: 0,
  issues: [] as IssueRef[],
  partial: false,
});

/** The last two weeks of changes, judged. */
async function previewEvents(
  db: Database,
  workspaceId: string,
  rule: PreviewInput & { trigger: EventTrigger },
  now: Date,
  viewerId: string,
) {
  const since = new Date(now.getTime() - AUTOMATION_PREVIEW_DAYS * DAY_MS);
  const { fired, partial } = await firedSince(db, workspaceId, rule.trigger, since);
  const ids = [...new Set(fired.map((f) => f.entityId))];
  const onDocuments = SOURCES[rule.trigger].entity === 'document';
  const byId = onDocuments
    ? await documentsByIds(db, workspaceId, ids, viewerId)
    : await issuesByIds(db, workspaceId, ids, viewerId);
  let matched = 0;
  const shown = new Map<string, IssueRef>();
  for (const { entityId, payload } of fired) {
    const subject = byId.get(entityId);
    if (!subject) continue;
    const added = rule.trigger === 'issue.label_added' ? (strings(payload.added) ?? []) : null;
    const seen = onDocuments ? subject : asSeen(subject as Issue, rule.trigger, payload);
    if (!matchesAny(rule, seen, added)) continue;
    matched += 1;
    if (!onDocuments && shown.size < AUTOMATION_PREVIEW_SHOWN && !shown.has(entityId)) {
      const issue = subject as Issue;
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

const step = (kind: string, fields: Partial<Step> = {}): Step => ({
  kind,
  ok: true,
  text: null,
  count: null,
  issues: [],
  ...fields,
});

async function boardOk(db: Database, workspaceId: string, projectId: string, viewerId: string) {
  const [board] = await db
    .select({ archived: projects.archived })
    .from(projects)
    .where(
      and(
        eq(projects.id, projectId),
        eq(projects.workspaceId, workspaceId),
        projectRowVisibleTo(viewerId),
      ),
    );
  return board !== undefined && !board.archived;
}

/** What one action would do now, read only. */
async function dryStep(
  db: Database,
  workspaceId: string,
  action: AutomationAction,
  payload: unknown,
  viewerId: string,
): Promise<Step> {
  switch (action.kind) {
    case 'file_issue': {
      const board = await boardOk(db, workspaceId, action.projectId, viewerId);
      const template = await templateOf(db, workspaceId, action.templateId).catch(() => null);
      const { title } = wordsToFile(payload, action, template);
      return step(action.kind, { ok: board && title !== null, text: title });
    }
    case 'comment_by_key': {
      const key = issueKeyAt(payload, action.keyPath);
      const found = key ? await issueByKey(db, workspaceId, key) : null;
      const issue =
        found && (await mayReadIssue(db, workspaceId, found.id, viewerId)) ? found : null;
      const shown = issue ? [{ id: issue.id, key: issue.key, title: issue.title }] : [];
      return step(action.kind, { ok: issue !== null, text: key, issues: shown });
    }
    case 'move_matching': {
      if (!(await boardOk(db, workspaceId, action.projectId, viewerId)))
        return step(action.kind, { ok: false });
      const moving = await matchingOn(db, workspaceId, action);
      return step(action.kind, {
        count: moving.length,
        issues: moving
          .slice(0, AUTOMATION_PREVIEW_SHOWN)
          .map(({ id, key, title }) => ({ id, key, title })),
      });
    }
    case 'post_to_channel': {
      const [room] = await db
        .select({ name: channels.name })
        .from(channels)
        .where(and(eq(channels.id, action.channelId), eq(channels.workspaceId, workspaceId)));
      return step(action.kind, { ok: room !== undefined, text: room?.name ?? null });
    }
    default:
      return step(action.kind);
  }
}

async function dryRun(
  db: Database,
  workspaceId: string,
  actions: readonly AutomationAction[],
  payload: unknown,
  viewerId: string,
) {
  const steps: Step[] = [];
  for (const action of actions) {
    steps.push(await dryStep(db, workspaceId, action, payload, viewerId));
  }
  return steps;
}

/** The next runs, and what the first would do now. */
async function previewSchedule(
  db: Database,
  workspaceId: string,
  rule: PreviewInput,
  now: Date,
  viewerId: string,
) {
  if (!rule.schedule) return { ...empty(0), nextRuns: [] };
  const actions = rule.action ? [rule.action, ...rule.moreActions] : [];
  return {
    ...empty(0),
    nextRuns: nextSlots(rule.schedule, now, NEXT_RUNS_SHOWN),
    branch: actions.length > 0 ? 0 : null,
    steps: await dryRun(db, workspaceId, actions, null, viewerId),
  };
}

/** What a sample delivery would do. */
async function previewSample(
  db: Database,
  workspaceId: string,
  rule: PreviewInput,
  viewerId: string,
) {
  if (rule.sample === undefined || !rule.action) return { ...empty(0), sampleOk: null };
  let payload: unknown;
  try {
    payload = JSON.parse(rule.sample);
  } catch {
    return { ...empty(0), sampleOk: false };
  }
  const chosen = chooseBranch({ ...rule, action: rule.action }, payloadSubject(payload), null);
  return {
    ...empty(0),
    sampleOk: true,
    branch: chosen?.branch ?? null,
    steps: chosen ? await dryRun(db, workspaceId, chosen.actions, payload, viewerId) : [],
  };
}

export async function previewRule(
  db: Database,
  workspaceId: string,
  rule: PreviewInput,
  viewerId: string,
  now: Date = new Date(),
) {
  if (rule.trigger === 'schedule') return previewSchedule(db, workspaceId, rule, now, viewerId);
  if (rule.trigger === 'webhook.received') return previewSample(db, workspaceId, rule, viewerId);
  return previewEvents(db, workspaceId, { ...rule, trigger: rule.trigger }, now, viewerId);
}
