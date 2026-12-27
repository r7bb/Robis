import {
  type AuditActor,
  type Executor,
  issueLabels,
  issues,
  labels,
  mayReadIssue,
  notifications,
  notify,
  projectRowVisibleTo,
  projects,
  recordAgentChanges,
  recordAudit,
  type Tx,
  triageWatcher,
  users,
  workflowProposals,
} from '@robis/database';
import {
  can,
  PROPOSAL_EXPIRY_DAYS,
  type Proposal,
  type ProposalChange,
  type ProposalField,
  type Role,
  type UpdateIssueInput,
  updateIssueSchema,
  type WorkflowKey,
} from '@robis/shared';
import { and, eq, inArray, isNull, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { ApiError } from '../errors.ts';
import { applyIssueUpdate, assertAssignable } from '../routes/issue-writes.ts';
import { labelsStillHere, replaceLabels } from '../routes/labels.ts';
import { pauseIfMostlyDeclined } from './catalogue.ts';

/**
 * Proposals (agent workflows, slice 1): a change an agent asks a person to
 * make. Filed by the agent through its own token; approved or declined by
 * a person, whose approval makes the change through the same writes as
 * their own edit, with the agent as delegate, so the trail, the agent's
 * change record, Undo and the seven-day judgement all work unchanged.
 */

const DAY_MS = 86_400_000;

const PRIORITY_WORDS: Record<string, string> = {
  NONE: 'No priority',
  LOW: 'Priority Low',
  MEDIUM: 'Priority Medium',
  HIGH: 'Priority High',
  URGENT: 'Priority Urgent',
};

/** "Bug", "Bug and UI", "Bug, UI and Docs". */
function listed(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** The change in words: "Priority High, label Bug, assign Sam". */
function proposalSummary(
  change: ProposalChange,
  names: { labels: ReadonlyMap<string, string>; people: ReadonlyMap<string, string> },
): string {
  const parts: string[] = [];
  if (change.priority) parts.push(PRIORITY_WORDS[change.priority] ?? change.priority);
  const labelNames = (change.labelIds ?? []).flatMap((id) => {
    const name = names.labels.get(id);
    return name ? [name] : [];
  });
  if (labelNames.length) {
    parts.push(`${labelNames.length === 1 ? 'label' : 'labels'} ${listed(labelNames)}`);
  }
  if (change.assigneeId) parts.push(`assign ${names.people.get(change.assigneeId) ?? 'someone'}`);
  const text = parts.join(', ');
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : 'No change left to make';
}

/** The label and people names a set of changes needs to be said in words. */
async function namesFor(db: Executor, workspaceId: string, changes: readonly ProposalChange[]) {
  const labelIds = [...new Set(changes.flatMap((change) => change.labelIds ?? []))];
  const peopleIds = [
    ...new Set(changes.flatMap((change) => (change.assigneeId ? [change.assigneeId] : []))),
  ];
  const [labelRows, peopleRows] = await Promise.all([
    labelIds.length
      ? db
          .select({ id: labels.id, name: labels.name })
          .from(labels)
          .where(and(eq(labels.workspaceId, workspaceId), inArray(labels.id, labelIds)))
      : [],
    peopleIds.length
      ? db
          .select({ id: users.id, name: users.name })
          .from(users)
          .where(inArray(users.id, peopleIds))
      : [],
  ]);
  return {
    labels: new Map(labelRows.map((label) => [label.id, label.name])),
    people: new Map(peopleRows.map((person) => [person.id, person.name])),
  };
}

export type Viewer = { id: string; role: Role };

type Row = {
  id: string;
  workspaceId: string;
  workflow: string | null;
  step: string;
  issueId: string;
  agentId: string;
  approverId: string | null;
  change: ProposalChange;
  status: Proposal['status'];
  reason: string | null;
  createdAt: Date;
  expiresAt: Date;
  decidedAt: Date | null;
};

/**
 * Whether this person may answer: the one asked, an admin of the
 * workspace, or, when nobody in particular was asked, anyone who may edit
 * issues. Never a guest, never an agent: a person decides.
 */
function mayDecide(viewer: Viewer & { kind?: string }, row: Pick<Row, 'approverId'>) {
  if (viewer.kind === 'agent' || !can(viewer.role, 'issue:update')) return false;
  if (row.approverId === null || row.approverId === viewer.id) return true;
  return can(viewer.role, 'automation:manage');
}

/** A pending proposal past its day reads as expired, before the hourly sweep marks it. */
const statusAt = (row: Pick<Row, 'status' | 'expiresAt'>, now: Date): Proposal['status'] =>
  row.status === 'pending' && row.expiresAt.getTime() <= now.getTime() ? 'expired' : row.status;

/** Proposals as the API answers with them, names and summary included. */
export async function readProposals(
  db: Executor,
  workspaceId: string,
  where: SQL | undefined,
  viewer: Viewer & { kind?: string },
): Promise<Proposal[]> {
  const agent = alias(users, 'agent');
  const approver = alias(users, 'approver');
  const decider = alias(users, 'decider');
  const rows = await db
    .select({
      row: workflowProposals,
      issueKey: sql<string>`${projects.key} || '-' || ${issues.number}`,
      issueTitle: issues.title,
      agentName: agent.name,
      approverName: approver.name,
      decidedByName: decider.name,
    })
    .from(workflowProposals)
    .innerJoin(issues, eq(issues.id, workflowProposals.issueId))
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .innerJoin(agent, eq(agent.id, workflowProposals.agentId))
    .leftJoin(approver, eq(approver.id, workflowProposals.approverId))
    .leftJoin(decider, eq(decider.id, workflowProposals.decidedBy))
    .where(
      and(
        eq(workflowProposals.workspaceId, workspaceId),
        where,
        // Never one about an issue on a private board the viewer is not on.
        projectRowVisibleTo(viewer.id),
      ),
    )
    .orderBy(workflowProposals.createdAt)
    .limit(50);
  if (rows.length === 0) return [];

  const names = await namesFor(
    db,
    workspaceId,
    rows.map(({ row }) => row.change),
  );
  const now = new Date();

  return rows.map(({ row, issueKey, issueTitle, agentName, approverName, decidedByName }) => {
    const status = statusAt(row, now);
    return {
      id: row.id,
      workflow: (row.workflow as WorkflowKey | null) ?? null,
      step: row.step,
      issueId: row.issueId,
      issueKey,
      issueTitle,
      agentId: row.agentId,
      agentName,
      approverId: row.approverId,
      approverName: approverName ?? null,
      change: row.change,
      summary: proposalSummary(row.change, names),
      status,
      reason: row.reason,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      decidedAt: row.decidedAt,
      decidedByName: decidedByName ?? null,
      canDecide: status === 'pending' && mayDecide(viewer, row),
    };
  });
}

/** Who is asked about a change to this issue: whoever's week it is on its board's triage rota. */
export async function approverForIssue(
  db: Executor,
  workspaceId: string,
  issue: { projectId: string },
  now: Date,
): Promise<string | null> {
  const [project] = await db
    .select({ triageRota: projects.triageRota, triageRotaFrom: projects.triageRotaFrom })
    .from(projects)
    .where(and(eq(projects.id, issue.projectId), eq(projects.workspaceId, workspaceId)));
  if (!project) return null;
  const watcher = await triageWatcher(db, workspaceId, project, now.toISOString().slice(0, 10));
  return watcher?.id ?? null;
}

/** An issue of this workspace, locked for the change. */
async function lockedIssue(tx: Tx, workspaceId: string, issueId: string) {
  const [issue] = await tx
    .select()
    .from(issues)
    .where(and(eq(issues.id, issueId), eq(issues.workspaceId, workspaceId)))
    .for('update');
  if (!issue) throw ApiError.notFound('Issue not found');
  const [project] = await tx
    .select({ key: projects.key })
    .from(projects)
    .where(eq(projects.id, issue.projectId));
  return { ...issue, key: `${project!.key}-${issue.number}` };
}

const sortedIds = (ids: Iterable<string>) => [...new Set(ids)].sort();

/**
 * Make a change on an issue, in the caller's transaction, as `actor`, with
 * `agentId` recorded as delegate: priority and assignee through the issue
 * update (checked by its own schema), labels added through the labels
 * write. Each field is recorded as the agent's change, with its value
 * before. Returns the fields that changed.
 */
export async function makeChange(
  tx: Tx,
  actor: AuditActor,
  input: { workspaceId: string; issueId: string; agentId: string; change: ProposalChange },
): Promise<ProposalField[]> {
  const { workspaceId, issueId, agentId, change } = input;
  const issue = await lockedIssue(tx, workspaceId, issueId);
  const made: ProposalField[] = [];

  const fields: UpdateIssueInput = {};
  if (change.priority && change.priority !== issue.priority) fields.priority = change.priority;
  if (change.assigneeId && change.assigneeId !== issue.assigneeId) {
    await assertAssignable(tx, workspaceId, change.assigneeId);
    fields.assigneeId = change.assigneeId;
  }
  if (Object.keys(fields).length > 0) {
    // The schema a person's own edit is checked against.
    const checked = updateIssueSchema.parse(fields);
    await applyIssueUpdate(tx, actor, {
      workspaceId,
      issueId,
      input: checked,
      delegateId: agentId,
      issueKey: issue.key,
      title: issue.title,
      previous: issue,
    });
    if (checked.priority) made.push('priority');
    if (checked.assigneeId) made.push('assigneeId');
  }

  if (change.labelIds?.length) {
    const current = (
      await tx
        .select({ labelId: issueLabels.labelId })
        .from(issueLabels)
        .where(eq(issueLabels.issueId, issueId))
    ).map((row) => row.labelId);
    // A label removed since the proposal was made is left out, not refused.
    const still = await labelsStillHere(tx, workspaceId, change.labelIds, true);
    const wanted = sortedIds([...current, ...still]);
    const before = sortedIds(current);
    if (wanted.length !== before.length) {
      await replaceLabels(tx, actor, { workspaceId, issueId, wanted });
      await tx
        .update(issues)
        .set({ delegateId: agentId, updatedAt: new Date() })
        .where(eq(issues.id, issueId));
      await recordAgentChanges(tx, [
        {
          workspaceId,
          agentId,
          entityType: 'issue',
          entityId: issueId,
          field: 'labels',
          before,
          after: wanted,
        },
      ]);
      made.push('labelIds');
    }
  }
  return made;
}

/** Split a change into what may be made at once and what must wait for a person. */
export function splitChange(
  change: ProposalChange,
  allowed: { priority: boolean; labels: boolean },
): { direct: ProposalChange | null; waiting: ProposalChange | null } {
  const direct: ProposalChange = {};
  const waiting: ProposalChange = {};
  if (change.priority) (allowed.priority ? direct : waiting).priority = change.priority;
  if (change.labelIds) (allowed.labels ? direct : waiting).labelIds = change.labelIds;
  // Assignment always waits for a person.
  if (change.assigneeId) waiting.assigneeId = change.assigneeId;
  const some = (part: ProposalChange) => Object.keys(part).length > 0;
  return { direct: some(direct) ? direct : null, waiting: some(waiting) ? waiting : null };
}

/**
 * File a proposal, in the caller's transaction, and tell whoever is asked.
 * One waits per agent, issue and step: a second for the same is refused as
 * a conflict, so a retried run does not ask twice.
 */
export async function fileProposal(
  tx: Tx,
  actor: AuditActor,
  input: {
    workspaceId: string;
    agentId: string;
    workflow: WorkflowKey | null;
    step: string;
    issueId: string;
    change: ProposalChange;
    approverId: string | null;
  },
  now: Date = new Date(),
): Promise<string> {
  const issue = await lockedIssue(tx, input.workspaceId, input.issueId);
  const [made] = await tx
    .insert(workflowProposals)
    .values({
      workspaceId: input.workspaceId,
      workflow: input.workflow,
      agentId: input.agentId,
      step: input.step,
      issueId: input.issueId,
      change: input.change,
      approverId: input.approverId,
      expiresAt: new Date(now.getTime() + PROPOSAL_EXPIRY_DAYS * DAY_MS),
    })
    .onConflictDoNothing()
    .returning({ id: workflowProposals.id });
  if (!made) {
    throw ApiError.conflict('A proposal from this step already waits on that issue', 'proposed');
  }
  await recordAudit(tx, actor, {
    workspaceId: input.workspaceId,
    entityType: 'issue',
    entityId: input.issueId,
    eventType: 'issue.proposal_made',
    payload: {
      key: issue.key,
      proposalId: made.id,
      workflow: input.workflow,
      step: input.step,
      fields: Object.keys(input.change),
    },
  });
  if (input.approverId) {
    await notify(tx, [
      {
        userId: input.approverId,
        workspaceId: input.workspaceId,
        actorId: input.agentId,
        kind: 'proposal',
        entityType: 'proposal',
        entityId: made.id,
        dedupeKey: `proposal:${made.id}`,
        payload: {
          issueId: input.issueId,
          issueKey: issue.key,
          issueTitle: issue.title,
          proposalId: made.id,
          body: proposalSummary(
            input.change,
            await namesFor(tx, input.workspaceId, [input.change]),
          ),
        },
      },
    ]);
  }
  return made.id;
}

/** A pending proposal of this workspace, locked for a decision; refused if it is not one. */
async function pendingFor(tx: Tx, workspaceId: string, proposalId: string, now: Date) {
  const [row] = await tx
    .select()
    .from(workflowProposals)
    .where(
      and(eq(workflowProposals.id, proposalId), eq(workflowProposals.workspaceId, workspaceId)),
    )
    .for('update');
  if (!row) throw ApiError.notFound('Proposal not found');
  const status = statusAt(row, now);
  if (status !== 'pending') {
    throw ApiError.conflict(
      status === 'expired'
        ? 'That proposal lapsed after seven days; nothing was changed'
        : `That proposal was already ${status}`,
      `proposal_${status}`,
    );
  }
  return row;
}

function assertMayDecide(viewer: Viewer & { kind?: string }, row: Pick<Row, 'approverId'>) {
  if (!mayDecide(viewer, row)) {
    throw ApiError.forbidden('This proposal is for someone else to decide');
  }
}

/** Its bell entries are done once it is answered, by whoever answered it. */
async function clearNotices(tx: Tx, proposalId: string, now: Date) {
  await tx
    .update(notifications)
    .set({ readAt: now })
    .where(
      and(
        eq(notifications.kind, 'proposal'),
        eq(notifications.entityId, proposalId),
        isNull(notifications.readAt),
      ),
    );
}

/** Approve: the change is made as the approver, with the agent as delegate. */
export async function approveProposal(
  tx: Tx,
  actor: AuditActor,
  viewer: Viewer & { kind?: string },
  input: { workspaceId: string; proposalId: string },
  now: Date = new Date(),
) {
  const row = await pendingFor(tx, input.workspaceId, input.proposalId, now);
  // About an issue on a private board they are not on: not there for them.
  if (!(await mayReadIssue(tx, input.workspaceId, row.issueId, viewer.id))) {
    throw ApiError.notFound('Proposal not found');
  }
  assertMayDecide(viewer, row);
  const made = await makeChange(tx, actor, {
    workspaceId: input.workspaceId,
    issueId: row.issueId,
    agentId: row.agentId,
    change: row.change,
  });
  await tx
    .update(workflowProposals)
    .set({ status: 'approved', decidedBy: viewer.id, decidedAt: now })
    .where(eq(workflowProposals.id, row.id));
  await recordAudit(tx, actor, {
    workspaceId: input.workspaceId,
    entityType: 'issue',
    entityId: row.issueId,
    eventType: 'issue.proposal_approved',
    payload: {
      proposalId: row.id,
      workflow: row.workflow,
      step: row.step,
      delegateId: row.agentId,
      fields: made,
    },
  });
  await clearNotices(tx, row.id, now);
  return row;
}

/** Decline: nothing changes; the reason, if given, is kept with it. */
export async function declineProposal(
  tx: Tx,
  actor: AuditActor,
  viewer: Viewer & { kind?: string },
  input: { workspaceId: string; proposalId: string; reason: string | null },
  now: Date = new Date(),
) {
  const row = await pendingFor(tx, input.workspaceId, input.proposalId, now);
  // About an issue on a private board they are not on: not there for them.
  if (!(await mayReadIssue(tx, input.workspaceId, row.issueId, viewer.id))) {
    throw ApiError.notFound('Proposal not found');
  }
  assertMayDecide(viewer, row);
  await tx
    .update(workflowProposals)
    .set({ status: 'declined', reason: input.reason, decidedBy: viewer.id, decidedAt: now })
    .where(eq(workflowProposals.id, row.id));
  await recordAudit(tx, actor, {
    workspaceId: input.workspaceId,
    entityType: 'issue',
    entityId: row.issueId,
    eventType: 'issue.proposal_declined',
    payload: {
      proposalId: row.id,
      workflow: row.workflow,
      step: row.step,
      delegateId: row.agentId,
      // Whether one was given: the words stay with the proposal, not the trail.
      withReason: input.reason !== null,
    },
  });
  await clearNotices(tx, row.id, now);
  // Mostly declined over thirty days: the workflow pauses itself.
  if (row.workflow)
    await pauseIfMostlyDeclined(tx, input.workspaceId, row.workflow as WorkflowKey, now);
  return row;
}
