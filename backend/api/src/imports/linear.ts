import type { IssuePriority, IssueStatus } from '@robis/shared';
import { z } from 'zod';
import {
  dayFrom,
  type ImportedIssue,
  type ImportProblem,
  originally,
  PROBLEMS_KEPT,
  pointsFrom,
  sourceKey,
} from './model.ts';
import {
  askJson,
  type Fetch,
  REMOTE_COMMENTS_PER_ISSUE,
  REMOTE_IMPORT_MAX_ISSUES,
  RemoteRefused,
} from './remote.ts';

/**
 * Issues from a Linear team, through Linear's GraphQL API with a personal
 * API key the person pastes. The address is fixed; the key goes in the
 * request's header for this import alone. Each issue is keyed by its id in
 * Linear, so a rerun (or one picking up after an interrupted import) adds
 * only what is not here yet.
 */

const LINEAR_API = 'https://api.linear.app/graphql';
/** Issues a page: with their labels, comments and relations, well inside Linear's limit on one query's size. */
const PAGE = 50;
const PAGES_MAX = Math.ceil(REMOTE_IMPORT_MAX_ISSUES / PAGE);
const NAME = 'Linear';
const BAD_KEY = 'Linear did not accept that key, or cannot show that team to it.';

const TEAMS_QUERY = `query RobisTeams { teams(first: 100) { nodes { id name key issueCount } } }`;
const ISSUES_QUERY = `query RobisIssues($team: String!, $after: String) {
  team(id: $team) {
    issues(first: ${PAGE}, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id identifier title description priority estimate dueDate createdAt
        state { name type }
        assignee { email }
        parent { id }
        labels(first: 20) { nodes { name } }
        comments(first: ${REMOTE_COMMENTS_PER_ISSUE}) { nodes { body createdAt user { name } } }
        relations(first: 20) { nodes { type relatedIssue { id } } }
      }
    }
  }
}`;

const nodes = <T extends z.ZodType>(item: T) =>
  z.object({ nodes: z.array(z.unknown()).transform((rows) => rows.filter(isValid(item))) });
const isValid =
  <T extends z.ZodType>(schema: T) =>
  (row: unknown): row is z.infer<T> =>
    schema.safeParse(row).success;

const commentSchema = z.object({
  body: z.string().nullable().optional(),
  createdAt: z.string().nullable().optional(),
  user: z.object({ name: z.string().nullable().optional() }).nullable().optional(),
});
const relationSchema = z.object({
  type: z.string(),
  relatedIssue: z.object({ id: z.string() }).nullable().optional(),
});

export const linearIssueSchema = z.object({
  id: z.string().min(1),
  identifier: z.string().nullable().optional(),
  title: z.string(),
  description: z.string().nullable().optional(),
  priority: z.number().nullable().optional(),
  estimate: z.number().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  createdAt: z.string().nullable().optional(),
  state: z.object({ name: z.string(), type: z.string() }).nullable().optional(),
  assignee: z.object({ email: z.string().nullable().optional() }).nullable().optional(),
  parent: z.object({ id: z.string() }).nullable().optional(),
  labels: nodes(z.object({ name: z.string() }))
    .nullable()
    .optional(),
  comments: nodes(commentSchema).nullable().optional(),
  relations: nodes(relationSchema).nullable().optional(),
});
export type LinearIssue = z.infer<typeof linearIssueSchema>;

/** Linear's kind of status as this app's: triage and backlog wait, duplicates are cancelled. */
export function linearStatus(type: string | null | undefined): IssueStatus {
  switch (type) {
    case 'started':
      return 'IN_PROGRESS';
    case 'completed':
      return 'DONE';
    case 'canceled':
    case 'duplicate':
      return 'CANCELED';
    default:
      return 'TODO';
  }
}

const PRIORITIES: Record<number, IssuePriority> = { 1: 'URGENT', 2: 'HIGH', 3: 'MEDIUM', 4: 'LOW' };

/** Linear's priority (0 none, 1 urgent to 4 low) as this app's. */
export function linearPriority(value: number | null | undefined): IssuePriority {
  return (value !== null && value !== undefined && PRIORITIES[value]) || 'NONE';
}

const keyOf = (id: string) => sourceKey('linear', id);

/** The labels Linear marks a kind of work with, as the type they mean. */
const TYPE_LABELS: Readonly<Record<string, string>> = { bug: 'Bug', feature: 'Feature' };

/** The type a Linear issue's labels mark it as: the first named Bug or Feature, or none. */
export function typeFromLabels(labels: readonly { name: string }[]): string | null {
  for (const label of labels) {
    const type = TYPE_LABELS[label.name.trim().toLowerCase()];
    if (type) return type;
  }
  return null;
}

/** One Linear issue as it comes in. */
export function linearIssueFrom(issue: LinearIssue): ImportedIssue {
  const related = issue.relations?.nodes ?? [];
  const others = (types: string[]) =>
    related.flatMap((r) =>
      types.includes(r.type) && r.relatedIssue ? [keyOf(r.relatedIssue.id)] : [],
    );
  const comments = [...(issue.comments?.nodes ?? [])]
    .filter((c) => c.body?.trim())
    .sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''))
    .map((c) => originally(c.user?.name, c.createdAt, c.body ?? ''));
  return {
    key: keyOf(issue.id),
    title: issue.title.trim() || issue.identifier || 'Untitled',
    description: issue.description?.trim() || null,
    status: linearStatus(issue.state?.type),
    // Matched to one of the board's own statuses of that name, never made.
    state: issue.state?.name ? { name: issue.state.name, colour: null } : null,
    priority: linearPriority(issue.priority),
    labels: (issue.labels?.nodes ?? []).map((label) => ({ name: label.name, colour: null })),
    // Linear marks a bug or a feature with a label: it becomes the type too.
    type: typeFromLabels(issue.labels?.nodes ?? []),
    comments,
    assigneeEmail: issue.assignee?.email?.trim().toLowerCase() || null,
    dueOn: dayFrom(issue.dueDate),
    estimatePoints: pointsFrom(issue.estimate),
    parentKey: issue.parent ? keyOf(issue.parent.id) : null,
    blocksKeys: others(['blocks']),
    relatedKeys: others(['related', 'similar']),
  };
}

/** Linear's answer, or a refusal when it reports errors instead of data. */
async function ask(fetcher: Fetch, apiKey: string, query: string, variables: object) {
  const body = await askJson(
    fetcher,
    NAME,
    LINEAR_API,
    {
      method: 'POST',
      headers: {
        // A personal API key goes as it is, with no "Bearer" before it.
        authorization: apiKey,
        'content-type': 'application/json',
        'user-agent': 'robis-import',
      },
      body: JSON.stringify({ query, variables }),
    },
    BAD_KEY,
  );
  const parsed = z
    .object({
      data: z.record(z.string(), z.unknown()).nullable().optional(),
      errors: z.unknown().optional(),
    })
    .safeParse(body);
  if (!parsed.success || !parsed.data.data || parsed.data.errors) {
    throw new RemoteRefused(BAD_KEY, 400);
  }
  return parsed.data.data;
}

const teamsSchema = z.object({
  teams: z.object({
    nodes: z.array(
      z.object({ id: z.string(), name: z.string(), key: z.string(), issueCount: z.number() }),
    ),
  }),
});

/** The teams the key can read, each with how many issues it has. */
export async function linearTeams(apiKey: string, fetcher: Fetch = fetch) {
  const parsed = teamsSchema.safeParse(await ask(fetcher, apiKey, TEAMS_QUERY, {}));
  if (!parsed.success) throw new RemoteRefused(BAD_KEY, 400);
  return parsed.data.teams.nodes.map((team) => ({
    id: team.id,
    name: team.name,
    key: team.key,
    issues: team.issueCount,
  }));
}

const pageSchema = z.object({
  team: z
    .object({
      issues: z.object({
        pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() }),
        nodes: z.array(z.unknown()),
      }),
    })
    .nullable(),
});

/** Every issue of a team, up to the most an import reads, oldest first as GitHub's are. */
export async function linearIssues(
  apiKey: string,
  teamId: string,
  fetcher: Fetch = fetch,
): Promise<{ issues: ImportedIssue[]; problems: ImportProblem[] }> {
  const raw: unknown[] = [];
  let after: string | null = null;
  let more = true;
  for (let page = 0; more && page < PAGES_MAX; page++) {
    const parsed = pageSchema.safeParse(
      await ask(fetcher, apiKey, ISSUES_QUERY, { team: teamId, after }),
    );
    if (!parsed.success || !parsed.data.team) throw new RemoteRefused(BAD_KEY, 404);
    const { nodes: rows, pageInfo } = parsed.data.team.issues;
    raw.push(...rows);
    more = pageInfo.hasNextPage && Boolean(pageInfo.endCursor);
    after = pageInfo.endCursor;
  }
  const problems: ImportProblem[] = [];
  const found: LinearIssue[] = [];
  for (const [i, row] of raw.slice(0, REMOTE_IMPORT_MAX_ISSUES).entries()) {
    const parsed = linearIssueSchema.safeParse(row);
    if (parsed.success) found.push(parsed.data);
    else if (problems.length < PROBLEMS_KEPT)
      problems.push({ row: i + 1, reason: 'Unreadable issue' });
  }
  if (more && problems.length < PROBLEMS_KEPT) {
    problems.push({
      row: REMOTE_IMPORT_MAX_ISSUES,
      reason: `The team has more than ${REMOTE_IMPORT_MAX_ISSUES} issues; the newest were brought.`,
    });
  }
  // Linear lists newest first; the board reads oldest at the bottom.
  found.sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''));
  return { issues: found.map(linearIssueFrom), problems };
}
