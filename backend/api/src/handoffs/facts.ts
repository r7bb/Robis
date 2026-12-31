import {
  agentHandoffs,
  comments,
  type Executor,
  issueBlocks,
  issuePullRequests,
  issueRelations,
  issues,
  memberNow,
  projectRowVisibleTo,
  projects,
  users,
  workflows,
  workspaceMembers,
} from '@robis/database';
import {
  type HANDOFF_LINK_KINDS,
  type HandoffStatus,
  type IssueStatus,
  mayHandTo,
} from '@robis/shared';
import { and, asc, desc, eq, inArray, isNotNull, notInArray, or, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { connectedRepositories } from '../github/connected-repos.ts';
import { BRIEF_COMMENTS_MAX, type BriefFacts } from './brief.ts';

/**
 * What the hand-off routes read: a hand-off with the names around it, the
 * agents one may hand to, and the facts a brief is built from. Every read
 * is held to one workspace.
 */

/** Sub-issues a brief names; more are on the issue. */
const SUB_ISSUES_MAX = 20;
/** Repositories a brief names, the most recently active first. */
const REPOSITORIES_MAX = 5;

const asker = alias(users, 'asker');
const agent = alias(users, 'agent');
const owner = alias(users, 'owner');

/** One hand-off as people see it, by id, in this workspace; null when it is not here. */
export async function handoffById(db: Executor, workspaceId: string, handoffId: string) {
  const [row] = await handoffRows(db, workspaceId, eq(agentHandoffs.id, handoffId));
  return row ?? null;
}

/** Hand-offs as people see them, newest first. */
export function handoffRows(db: Executor, workspaceId: string, where: SQL, limit = 10) {
  return db
    .select({
      id: agentHandoffs.id,
      issueId: agentHandoffs.issueId,
      agentId: agentHandoffs.agentId,
      agentName: agent.name,
      askedBy: agentHandoffs.askedBy,
      askedByName: asker.name,
      instructions: agentHandoffs.instructions,
      status: agentHandoffs.status,
      branch: agentHandoffs.branch,
      summary: agentHandoffs.summary,
      pullRequestUrl: agentHandoffs.pullRequestUrl,
      createdAt: agentHandoffs.createdAt,
      pickedUpAt: agentHandoffs.pickedUpAt,
      finishedAt: agentHandoffs.finishedAt,
    })
    .from(agentHandoffs)
    .innerJoin(agent, eq(agent.id, agentHandoffs.agentId))
    .leftJoin(asker, eq(asker.id, agentHandoffs.askedBy))
    .where(and(eq(agentHandoffs.workspaceId, workspaceId), where))
    .orderBy(desc(agentHandoffs.createdAt))
    .limit(limit);
}

export type HandoffRow = Awaited<ReturnType<typeof handoffRows>>[number];

/** The row as the contract shows it: who asked by name only. */
export function wireHandoff({ askedBy: _askedBy, ...row }: HandoffRow) {
  return row;
}

/**
 * The agents here an issue could be handed to, with who added each: agents
 * with a member's role, less the ones a workflow runs as, which act only
 * with a token made for each run.
 */
export async function workspaceAgents(db: Executor, workspaceId: string) {
  const workflowAgents = db
    .select({ id: workflows.agentId })
    .from(workflows)
    .where(and(eq(workflows.workspaceId, workspaceId), isNotNull(workflows.agentId)));
  return db
    .select({
      id: agent.id,
      name: agent.name,
      username: agent.username,
      createdBy: agent.createdBy,
      ownerName: owner.name,
    })
    .from(workspaceMembers)
    .innerJoin(agent, eq(agent.id, workspaceMembers.userId))
    .leftJoin(owner, eq(owner.id, agent.createdBy))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(agent.kind, 'agent'),
        // A guest agent may not change issues, so could never pick one up.
        eq(workspaceMembers.role, 'MEMBER'),
        notInArray(agent.id, workflowAgents),
      ),
    )
    .orderBy(asc(agent.name));
}

/** The agents this person may hand work to: the ones they added, or all of them for an admin. */
export async function eligibleAgents(
  db: Executor,
  workspaceId: string,
  person: { id: string; isAdmin: boolean },
) {
  const agents = await workspaceAgents(db, workspaceId);
  return agents
    .filter((one) => mayHandTo(one, person))
    .map(({ createdBy: _createdBy, ...one }) => one);
}

/**
 * An issue in this workspace with its key; null when it is not here, or
 * on a private board `viewerId` is not on.
 */
export async function issueWithKey(
  db: Executor,
  workspaceId: string,
  issueId: string,
  viewerId: string,
) {
  const [row] = await db
    .select({
      id: issues.id,
      projectId: issues.projectId,
      number: issues.number,
      projectKey: projects.key,
      title: issues.title,
      description: issues.description,
      status: issues.status,
      priority: issues.priority,
      dueOn: issues.dueOn,
      parentId: issues.parentId,
      triageEnteredAt: issues.triageEnteredAt,
    })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(
      and(
        eq(issues.id, issueId),
        eq(issues.workspaceId, workspaceId),
        projectRowVisibleTo(viewerId),
      ),
    );
  return row ? { ...row, key: `${row.projectKey}-${row.number}` } : null;
}

type Ref = { key: string; title: string; status: IssueStatus };

/** Issues by id in this workspace that `viewerId` may read, with their keys, in one read. */
export async function refsOf(db: Executor, workspaceId: string, ids: string[], viewerId: string) {
  if (ids.length === 0) return new Map<string, Ref>();
  const rows = await db
    .select({
      id: issues.id,
      number: issues.number,
      projectKey: projects.key,
      title: issues.title,
      status: issues.status,
    })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(
      and(
        eq(issues.workspaceId, workspaceId),
        inArray(issues.id, ids),
        projectRowVisibleTo(viewerId),
      ),
    );
  return new Map(
    rows.map((row) => [
      row.id,
      { key: `${row.projectKey}-${row.number}`, title: row.title, status: row.status },
    ]),
  );
}

type LinkKind = (typeof HANDOFF_LINK_KINDS)[number];

/** What the issue is linked to: its parent, sub-issues, blocks and relations. */
async function linkedIssues(
  db: Executor,
  workspaceId: string,
  issue: { id: string; parentId: string | null },
  /** The agent the brief is for: an issue on a private board it is not on is left out. */
  viewerId: string,
): Promise<BriefFacts['linkedIssues']> {
  const [children, blockedBy, blocking, related] = await Promise.all([
    db
      .select({ id: issues.id })
      .from(issues)
      .where(and(eq(issues.workspaceId, workspaceId), eq(issues.parentId, issue.id)))
      .orderBy(asc(issues.number))
      .limit(SUB_ISSUES_MAX),
    db
      .select({ id: issueBlocks.blockerId })
      .from(issueBlocks)
      .where(and(eq(issueBlocks.workspaceId, workspaceId), eq(issueBlocks.blockedId, issue.id))),
    db
      .select({ id: issueBlocks.blockedId })
      .from(issueBlocks)
      .where(and(eq(issueBlocks.workspaceId, workspaceId), eq(issueBlocks.blockerId, issue.id))),
    db
      .select({ low: issueRelations.lowId, high: issueRelations.highId })
      .from(issueRelations)
      .where(
        and(
          eq(issueRelations.workspaceId, workspaceId),
          or(eq(issueRelations.lowId, issue.id), eq(issueRelations.highId, issue.id)),
        ),
      ),
  ]);
  const byKind: [LinkKind, string[]][] = [
    ['parent', issue.parentId ? [issue.parentId] : []],
    ['sub_issue', children.map((row) => row.id)],
    ['blocked_by', blockedBy.map((row) => row.id)],
    ['blocking', blocking.map((row) => row.id)],
    ['related', related.map((row) => (row.low === issue.id ? row.high : row.low))],
  ];
  const refs = await refsOf(
    db,
    workspaceId,
    byKind.flatMap(([, ids]) => ids),
    viewerId,
  );
  return byKind.flatMap(([kind, ids]) =>
    ids.flatMap((id) => {
      const ref = refs.get(id);
      return ref ? [{ kind, ...ref }] : [];
    }),
  );
}

/** Everything a brief is built from, for a hand-off already known to be the agent's. */
export async function briefFacts(
  db: Executor,
  workspaceId: string,
  handoff: {
    id: string;
    issueId: string;
    /** The agent it was handed to: the brief holds only what it may read. */
    agentId: string;
    status: HandoffStatus;
    branch: string;
    instructions: string | null;
    askedByName: string | null;
    createdAt: Date;
  },
): Promise<BriefFacts | null> {
  const issue = await issueWithKey(db, workspaceId, handoff.issueId, handoff.agentId);
  if (!issue) return null;
  const [said, links, pulls, repos] = await Promise.all([
    db
      .select({
        authorName: users.name,
        authorKind: users.kind,
        authorRole: workspaceMembers.role,
        body: comments.body,
        createdAt: comments.createdAt,
      })
      .from(comments)
      .innerJoin(users, eq(users.id, comments.authorId))
      .leftJoin(
        workspaceMembers,
        and(
          eq(workspaceMembers.workspaceId, comments.workspaceId),
          eq(workspaceMembers.userId, comments.authorId),
          memberNow(),
        ),
      )
      .where(and(eq(comments.workspaceId, workspaceId), eq(comments.issueId, issue.id)))
      .orderBy(desc(comments.createdAt))
      .limit(BRIEF_COMMENTS_MAX),
    linkedIssues(db, workspaceId, issue, handoff.agentId),
    db
      .select({
        repo: issuePullRequests.repo,
        number: issuePullRequests.number,
        title: issuePullRequests.title,
        url: issuePullRequests.url,
        state: issuePullRequests.state,
      })
      .from(issuePullRequests)
      .where(
        and(
          eq(issuePullRequests.workspaceId, workspaceId),
          eq(issuePullRequests.issueId, issue.id),
        ),
      )
      .orderBy(desc(issuePullRequests.updatedAt)),
    connectedRepositories(db, workspaceId, REPOSITORIES_MAX),
  ]);
  const { id, branch, status, instructions, askedByName, createdAt } = handoff;
  return {
    workspaceId,
    handoff: { id, branch, status, instructions, askedByName, createdAt },
    issue: {
      id: issue.id,
      key: issue.key,
      title: issue.title,
      description: issue.description,
      status: issue.status,
      priority: issue.priority,
      dueOn: issue.dueOn,
    },
    comments: [...said].reverse(),
    linkedIssues: links,
    pullRequests: pulls.map((pr) => ({
      ...pr,
      state: pr.state as BriefFacts['pullRequests'][number]['state'],
    })),
    repositories: repos,
  };
}
