import {
  AUTOMATION_WEBHOOK_JOB,
  type AuditActor,
  type automationRules,
  channels,
  comments,
  type Database,
  type Executor,
  enqueue,
  issueLabels,
  issues,
  issueTemplates,
  labels,
  mayReadBoard,
  memberNow,
  messages,
  notify,
  projects,
  publishEvent,
  recordAudit,
  type Tx,
  workspaceMembers,
} from '@robis/database';
import {
  AUTOMATION_MOVE_MAX,
  type AutomationAction,
  can,
  conditionsHold,
  issueKeyAt,
  type Role,
  textAt,
} from '@robis/shared';
import { and, asc, eq, inArray, isNull, ne } from 'drizzle-orm';
import { applyIssueUpdate } from '../routes/issue-writes.ts';
import { fileIssue } from '../routes/issues.ts';

/**
 * Doing an automation rule's actions, as the rule (B9). One place for every
 * trigger: a change to an issue or a document, the clock, or a webhook. An
 * action that needs an issue gets the one the change was about; the rest
 * (file, post, move what matches) need none. Each throws, with a reason a
 * person can read in the rule's runs, when it cannot be done; the caller
 * runs them in one transaction, so a rule does all of its actions or none.
 * A note never repeats what an incoming payload said, only what was done.
 */

export type Rule = typeof automationRules.$inferSelect;

export type Issue = {
  id: string;
  projectId: string;
  key: string;
  title: string;
  status: string;
  priority: string;
  assigneeId: string | null;
  createdBy: string | null;
  labels: string[];
};

/** What a rule is acting on, and as whom. */
export type RunContext = {
  rule: Rule;
  depth: number;
  /** The audit event that set it off, if any. */
  eventId: string | null;
  /** What the run is known by: the event's id, or a schedule's or webhook's key. */
  runKey: string;
  trigger: string;
  /** The issue the change was about, for an issue trigger. */
  issue: Issue | null;
  /** An incoming webhook's body. */
  payload: unknown;
  /**
   * For a webhook delivery: a failed run is recorded under a key of its own,
   * so the sender's retry of the same delivery is run, not refused.
   */
  retryable?: boolean;
};

/** What to tell open pages once the run has committed. */
export type Change =
  | { type: 'issue'; issueId: string; projectId: string }
  | { type: 'created'; issueId: string; projectId: string; actorId: string }
  | { type: 'comment'; issueId: string }
  | { type: 'message'; channelId: string; messageId: string };

export type Done = { changes: Change[]; notes: string[]; issueId: string | null };

type Step = { changes: Change[]; note: string | null; issueId: string | null };

const actorOf = (ctx: RunContext): AuditActor => ({
  id: ctx.rule.id,
  kind: 'rule',
  depth: ctx.depth,
  requestId: null,
});

/** Whether someone is still in the workspace. */
async function stillHere(tx: Tx, workspaceId: string, userId: string | null) {
  if (!userId) return false;
  const [member] = await tx
    .select({ userId: workspaceMembers.userId })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, userId),
        memberNow(),
      ),
    );
  return member !== undefined;
}

/**
 * Who a rule writes as: the person who made it, while they are still here
 * and still allowed to manage automations. Someone moved to a role that may
 * not is no longer written as.
 */
async function authorOf(tx: Tx, rule: Rule, doing: string): Promise<string> {
  const [member] = rule.createdBy
    ? await tx
        .select({ role: workspaceMembers.role })
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.workspaceId, rule.workspaceId),
            eq(workspaceMembers.userId, rule.createdBy),
          ),
        )
    : [];
  if (!member) {
    throw new Error(`The person who wrote this rule has left, so it cannot ${doing}.`);
  }
  if (!can(member.role as Role, 'automation:manage')) {
    throw new Error(
      `The person who wrote this rule may no longer manage automations, so it cannot ${doing}.`,
    );
  }
  return rule.createdBy!;
}

function needIssue(ctx: RunContext): Issue {
  if (!ctx.issue) throw new Error('This action needs an issue, and this run is about none.');
  return ctx.issue;
}

/**
 * Whether a rule may reach a board: a public one, or a private one its
 * maker is on (private boards). A rule acts for its maker, so it never
 * reads or changes what they could not; a maker who is gone reaches no
 * private board. No board (null) hides nothing.
 */
export async function ruleMayReach(
  db: Executor,
  rule: Pick<Rule, 'workspaceId' | 'createdBy'>,
  projectId: string | null,
): Promise<boolean> {
  if (!projectId) return true;
  const [board] = await db
    .select({ private: projects.private })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.workspaceId, rule.workspaceId)));
  if (!board) return false;
  if (!board.private) return true;
  if (!rule.createdBy) return false;
  return mayReadBoard(db, rule.workspaceId, projectId, rule.createdBy);
}

/** A board the rule may work on; one hidden from its maker reads as gone. */
async function boardOf(tx: Tx, rule: Rule, projectId: string) {
  const [board] = await tx
    .select({ id: projects.id, archived: projects.archived })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.workspaceId, rule.workspaceId)));
  if (!board || board.archived || !(await ruleMayReach(tx, rule, board.id)))
    throw new Error('The board this rule works on is gone or archived.');
  return board;
}

async function addComment(tx: Tx, ctx: RunContext, issueId: string, body: string): Promise<Step> {
  const author = await authorOf(tx, ctx.rule, 'comment');
  const [row] = await tx
    .insert(comments)
    .values({
      workspaceId: ctx.rule.workspaceId,
      issueId,
      authorId: author,
      body: `${body}\n\n(Posted by the automation “${ctx.rule.name}”.)`,
    })
    .returning({ id: comments.id });
  await recordAudit(tx, actorOf(ctx), {
    workspaceId: ctx.rule.workspaceId,
    entityType: 'comment',
    entityId: row!.id,
    eventType: 'comment.created',
    payload: { issueId, rule: ctx.rule.name },
  });
  return { changes: [{ type: 'comment', issueId }], note: null, issueId };
}

async function notifyPerson(
  tx: Tx,
  ctx: RunContext,
  action: Extract<AutomationAction, { kind: 'notify' }>,
): Promise<Step> {
  const issue = needIssue(ctx);
  const to = action.who === 'assignee' ? issue.assigneeId : issue.createdBy;
  if (!(await stillHere(tx, ctx.rule.workspaceId, to)))
    throw new Error(`The issue has no ${action.who} in the workspace to tell.`);
  await notify(tx, [
    {
      userId: to!,
      workspaceId: ctx.rule.workspaceId,
      actorId: null,
      kind: 'nudge',
      entityType: 'issue',
      entityId: issue.id,
      dedupeKey: `automation:${ctx.rule.id}:${ctx.runKey}`,
      payload: { title: `${issue.key}: ${ctx.rule.name}`, body: action.message, issueId: issue.id },
    },
  ]);
  return { changes: [], note: null, issueId: null };
}

async function postToRoom(
  tx: Tx,
  ctx: RunContext,
  action: Extract<AutomationAction, { kind: 'post_to_channel' }>,
): Promise<Step> {
  const author = await authorOf(tx, ctx.rule, 'post');
  const [channel] = await tx
    .select({ id: channels.id })
    .from(channels)
    .where(and(eq(channels.id, action.channelId), eq(channels.workspaceId, ctx.rule.workspaceId)));
  if (!channel) throw new Error('The channel this rule posts to is gone.');
  const about = ctx.issue ? `${ctx.issue.key}, ` : '';
  const [row] = await tx
    .insert(messages)
    .values({
      workspaceId: ctx.rule.workspaceId,
      channelId: channel.id,
      authorId: author,
      body: `${action.body} (${about}by the automation “${ctx.rule.name}”)`,
    })
    .returning({ id: messages.id });
  return {
    changes: [{ type: 'message', channelId: channel.id, messageId: row!.id }],
    note: null,
    issueId: null,
  };
}

/** A webhook: the worker sends it, and may retry; the job holds ids only. */
async function sendOut(tx: Tx, ctx: RunContext): Promise<Step> {
  const issue = needIssue(ctx);
  if (!ctx.eventId) throw new Error('An outgoing webhook is sent only for a change to an issue.');
  await enqueue(tx, AUTOMATION_WEBHOOK_JOB, {
    ruleId: ctx.rule.id,
    workspaceId: ctx.rule.workspaceId,
    eventId: ctx.eventId,
    trigger: ctx.trigger,
    issueId: issue.id,
    issueKey: issue.key,
  });
  return { changes: [], note: null, issueId: null };
}

/** The title and words to file, the payload's first, then the rule's, then the template's. */
export function wordsToFile(
  payload: unknown,
  action: Extract<AutomationAction, { kind: 'file_issue' }>,
  template: { title: string; description: string | null } | null,
): { title: string | null; description: string | undefined } {
  const fromPayload = action.titlePath ? textAt(payload, action.titlePath, 200) : null;
  const title = fromPayload ?? (action.title || null) ?? template?.title ?? null;
  const description =
    (action.descriptionPath ? textAt(payload, action.descriptionPath, 20_000) : null) ??
    template?.description ??
    undefined;
  return { title, description };
}

export async function templateOf(
  tx: Tx | Database,
  workspaceId: string,
  templateId: string | null,
) {
  if (!templateId) return null;
  const [template] = await tx
    .select()
    .from(issueTemplates)
    .where(and(eq(issueTemplates.id, templateId), eq(issueTemplates.workspaceId, workspaceId)));
  if (!template) throw new Error('The template this rule files from is gone.');
  return template;
}

async function fileOne(
  tx: Tx,
  ctx: RunContext,
  action: Extract<AutomationAction, { kind: 'file_issue' }>,
): Promise<Step> {
  const { workspaceId } = ctx.rule;
  const author = await authorOf(tx, ctx.rule, 'file issues');
  const board = await boardOf(tx, ctx.rule, action.projectId);
  const template = await templateOf(tx, workspaceId, action.templateId);
  const { title, description } = wordsToFile(ctx.payload, action, template);
  if (!title) {
    throw new Error(
      action.titlePath
        ? `The payload has no words at “${action.titlePath}” for a title.`
        : 'This rule has no title to file.',
    );
  }
  const filed = await fileIssue(tx, actorOf(ctx), {
    user: { id: author, kind: 'human' },
    workspaceId,
    projectId: board.id,
    input: {
      title,
      ...(description ? { description } : {}),
      status: 'TODO',
      priority: (template?.priority ?? 'NONE') as 'NONE',
    },
  });
  // The template's labels that are still in the workspace.
  const kept = template?.labelIds.length
    ? await tx
        .select({ id: labels.id })
        .from(labels)
        .where(and(eq(labels.workspaceId, workspaceId), inArray(labels.id, template.labelIds)))
    : [];
  if (kept.length > 0) {
    await tx
      .insert(issueLabels)
      .values(kept.map((label) => ({ issueId: filed.id, labelId: label.id, workspaceId })));
  }
  return {
    changes: [{ type: 'created', issueId: filed.id, projectId: board.id, actorId: author }],
    // The run names its issue beside the note, for those who may read it; the note names none.
    note: 'Filed an issue.',
    issueId: filed.id,
  };
}

async function commentByKey(
  tx: Tx,
  ctx: RunContext,
  action: Extract<AutomationAction, { kind: 'comment_by_key' }>,
): Promise<Step> {
  const key = issueKeyAt(ctx.payload, action.keyPath);
  if (!key) throw new Error(`The payload has no issue key at “${action.keyPath}”.`);
  const found = await issueByKey(tx, ctx.rule.workspaceId, key);
  // An issue on a private board the rule's maker is not on answers as one that is not there.
  if (!found || !(await ruleMayReach(tx, ctx.rule, found.projectId)))
    throw new Error('No issue in this workspace has the key the payload names.');
  const words = action.bodyPath ? textAt(ctx.payload, action.bodyPath, 2000) : null;
  const body = [action.body, words].filter(Boolean).join('\n\n');
  if (!body) throw new Error(`The payload has no words at “${action.bodyPath}” to comment.`);
  const step = await addComment(tx, ctx, found.id, body);
  return { ...step, note: 'Commented on the issue.' };
}

/** The issue with this key (`ENG-12`) in the workspace, or null. */
export async function issueByKey(tx: Tx | Database, workspaceId: string, key: string) {
  const dash = key.lastIndexOf('-');
  const number = Number(key.slice(dash + 1));
  if (dash < 1 || !Number.isSafeInteger(number)) return null;
  const [row] = await tx
    .select({ id: issues.id, title: issues.title, projectId: issues.projectId })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(
      and(
        eq(issues.workspaceId, workspaceId),
        eq(projects.key, key.slice(0, dash)),
        eq(issues.number, number),
      ),
    );
  return row ? { ...row, key } : null;
}

/** How many of a board's issues are looked at for "move what matches", oldest change first. */
const MOVE_LOOKED_AT = 1000;

/** A board's issues, out of triage and not yet at `status`, that match every condition. */
export async function matchingOn(
  tx: Tx | Database,
  workspaceId: string,
  action: Extract<AutomationAction, { kind: 'move_matching' }>,
): Promise<Issue[]> {
  const rows = await tx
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
        eq(issues.projectId, action.projectId),
        isNull(issues.triageEnteredAt),
        ne(issues.status, action.status),
      ),
    )
    .orderBy(asc(issues.updatedAt), asc(issues.id))
    .limit(MOVE_LOOKED_AT);
  const ids = rows.map((row) => row.id);
  const named =
    ids.length === 0
      ? []
      : await tx
          .select({ issueId: issueLabels.issueId, name: labels.name })
          .from(issueLabels)
          .innerJoin(labels, eq(labels.id, issueLabels.labelId))
          .where(and(eq(issueLabels.workspaceId, workspaceId), inArray(issueLabels.issueId, ids)));
  const labelsOf = new Map<string, string[]>();
  for (const { issueId, name } of named) {
    labelsOf.set(issueId, [...(labelsOf.get(issueId) ?? []), name]);
  }
  return rows
    .map(({ projectKey, number, ...rest }) => ({
      ...rest,
      key: `${projectKey}-${number}`,
      labels: labelsOf.get(rest.id) ?? [],
    }))
    .filter((issue) => conditionsHold(action.conditions, issue, null))
    .slice(0, AUTOMATION_MOVE_MAX);
}

async function moveMatching(
  tx: Tx,
  ctx: RunContext,
  action: Extract<AutomationAction, { kind: 'move_matching' }>,
): Promise<Step> {
  await boardOf(tx, ctx.rule, action.projectId);
  const moving = await matchingOn(tx, ctx.rule.workspaceId, action);
  for (const issue of moving) {
    await applyIssueUpdate(tx, actorOf(ctx), {
      workspaceId: ctx.rule.workspaceId,
      issueId: issue.id,
      issueKey: issue.key,
      title: issue.title,
      input: { status: action.status },
      delegateId: null,
      previous: { status: issue.status, priority: issue.priority, assigneeId: issue.assigneeId },
    });
  }
  return {
    changes: moving.map((issue) => ({
      type: 'issue',
      issueId: issue.id,
      projectId: issue.projectId,
    })),
    note: moving.length === 1 ? 'Moved 1 issue.' : `Moved ${moving.length} issues.`,
    issueId: null,
  };
}

async function changeIssue(tx: Tx, ctx: RunContext, action: AutomationAction): Promise<Step> {
  const issue = needIssue(ctx);
  const input =
    action.kind === 'set_status'
      ? { status: action.status }
      : action.kind === 'set_priority'
        ? { priority: action.priority }
        : action.kind === 'assign'
          ? { assigneeId: action.userId }
          : null;
  if (!input) throw new Error('This rule’s action cannot change an issue.');
  if (action.kind === 'assign' && action.userId) {
    if (!(await stillHere(tx, ctx.rule.workspaceId, action.userId)))
      throw new Error('The person this rule assigns to has left the workspace.');
  }
  await applyIssueUpdate(tx, actorOf(ctx), {
    workspaceId: ctx.rule.workspaceId,
    issueId: issue.id,
    issueKey: issue.key,
    title: issue.title,
    input: input as Parameters<typeof applyIssueUpdate>[2]['input'],
    // A rule is no agent: nobody to name as the delegate, nothing to judge later.
    delegateId: null,
    previous: { status: issue.status, priority: issue.priority, assigneeId: issue.assigneeId },
  });
  return {
    changes: [{ type: 'issue', issueId: issue.id, projectId: issue.projectId }],
    note: null,
    issueId: null,
  };
}

async function applyOne(tx: Tx, ctx: RunContext, action: AutomationAction): Promise<Step> {
  switch (action.kind) {
    case 'comment':
      return addComment(tx, ctx, needIssue(ctx).id, action.body);
    case 'notify':
      return notifyPerson(tx, ctx, action);
    case 'post_to_channel':
      return postToRoom(tx, ctx, action);
    case 'webhook':
      return sendOut(tx, ctx);
    case 'file_issue':
      return fileOne(tx, ctx, action);
    case 'comment_by_key':
      return commentByKey(tx, ctx, action);
    case 'move_matching':
      return moveMatching(tx, ctx, action);
    default:
      return changeIssue(tx, ctx, action);
  }
}

/** Do each action in turn, in the caller's transaction. Throws, with a reason, when one cannot. */
export async function applyActions(
  tx: Tx,
  ctx: RunContext,
  actions: readonly AutomationAction[],
): Promise<Done> {
  const done: Done = { changes: [], notes: [], issueId: null };
  for (const action of actions) {
    const step = await applyOne(tx, ctx, action);
    done.changes.push(...step.changes);
    if (step.note) done.notes.push(step.note);
    done.issueId ??= step.issueId;
  }
  return done;
}

/** Tell open pages what the run changed, once it has committed. */
export async function publishChanges(
  db: Executor,
  ctx: RunContext,
  changes: readonly Change[],
): Promise<void> {
  const { workspaceId, id: actorId } = ctx.rule;
  for (const change of changes) {
    if (change.type === 'issue') {
      await publishEvent(db, {
        type: 'issue.updated',
        workspaceId,
        ...withoutType(change),
        actorId,
      });
    } else if (change.type === 'created') {
      await publishEvent(db, { type: 'issue.created', workspaceId, ...withoutType(change) });
    } else if (change.type === 'comment') {
      await publishEvent(db, {
        type: 'comment.created',
        workspaceId,
        issueId: change.issueId,
        actorId,
      });
    } else {
      await publishEvent(db, {
        type: 'message.created',
        workspaceId,
        ...withoutType(change),
        actorId,
      });
    }
  }
}

function withoutType<T extends { type: string }>(change: T): Omit<T, 'type'> {
  const { type: _type, ...rest } = change;
  return rest;
}
