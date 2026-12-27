import {
  agentHandoffs,
  comments,
  type Executor,
  githubLinks,
  issueBlocks,
  issuePullRequests,
  issueRelations,
  issues,
  projects,
  users,
  workflows,
  workspaceMembers,
} from '@robis/database';
import type { HANDOFF_LINK_KINDS, HandoffStatus, IssueStatus } from '@robis/shared';
import { and, asc, desc, eq, inArray, isNotNull, max, notInArray, or, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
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
 * The agents here an issue may be handed to: agent members, less the ones a
 * workflow runs as, which act only with a token made for each run.
 */
export async function eligibleAgents(db: Executor, workspaceId: string) {
  const workflowAgents = db
    .select({ id: workflows.agentId })
    .from(workflows)
    .where(and(eq(workflows.workspaceId, workspaceId), isNotNull(workflows.agentId)));
  return db
    .select({ id: users.id, name: users.name, username: users.username })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(users.kind, 'agent'),
        notInArray(users.id, workflowAgents),
      ),
    )
    .orderBy(asc(users.name));
}

/** An issue in this workspace with its key; null when it is not here. */
export async function issueWithKey(db: Executor, workspaceId: string, issueId: string) {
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
    .where(and(eq(issues.id, issueId), eq(issues.workspaceId, workspaceId)));
  return row ? { ...row, key: `${row.projectKey}-${row.number}` } : null;
}

type Ref = { key: string; title: string; status: IssueStatus };

/** Issues by id in this workspace, with their keys, in one read. */
export async function refsOf(db: Executor, workspaceId: string, ids: string[]) {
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
    .where(and(eq(issues.workspaceId, workspaceId), inArray(issues.id, ids)));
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
  );
  return byKind.flatMap(([kind, ids]) =>
    ids.flatMap((id) => {
      const ref = refs.get(id);
      return ref ? [{ kind, ...ref }] : [];
    }),
  );
}

/** The repositories this workspace's pull requests came from, when it is connected to GitHub. */
async function repositories(db: Executor, workspaceId: string): Promise<string[]> {
  const [link] = await db
    .select({ workspaceId: githubLinks.workspaceId })
    .from(githubLinks)
    .where(eq(githubLinks.workspaceId, workspaceId));
  if (!link) return [];
  const rows = await db
    .select({ repo: issuePullRequests.repo, latest: max(issuePullRequests.updatedAt) })
    .from(issuePullRequests)
    .where(eq(issuePullRequests.workspaceId, workspaceId))
    .groupBy(issuePullRequests.repo)
    .orderBy(desc(max(issuePullRequests.updatedAt)))
    .limit(REPOSITORIES_MAX);
  return rows.map((row) => row.repo);
}

/** Everything a brief is built from, for a hand-off already known to be the agent's. */
export async function briefFacts(
  db: Executor,
  workspaceId: string,
  handoff: {
    id: string;
    issueId: string;
    status: HandoffStatus;
    branch: string;
    instructions: string | null;
    askedByName: string | null;
    createdAt: Date;
  },
): Promise<BriefFacts | null> {
  const issue = await issueWithKey(db, workspaceId, handoff.issueId);
  if (!issue) return null;
  const [said, links, pulls, repos] = await Promise.all([
    db
      .select({
        authorName: users.name,
        authorKind: users.kind,
        body: comments.body,
        createdAt: comments.createdAt,
      })
      .from(comments)
      .innerJoin(users, eq(users.id, comments.authorId))
      .where(and(eq(comments.workspaceId, workspaceId), eq(comments.issueId, issue.id)))
      .orderBy(desc(comments.createdAt))
      .limit(BRIEF_COMMENTS_MAX),
    linkedIssues(db, workspaceId, issue),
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
    repositories(db, workspaceId),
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
