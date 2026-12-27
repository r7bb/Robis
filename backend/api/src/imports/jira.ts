import type { IssuePriority, IssueStatus } from '@robis/shared';
import { z } from 'zod';
import { adfToText } from './adf.ts';
import {
  dayFrom,
  type ImportedIssue,
  type ImportProblem,
  originally,
  PROBLEMS_KEPT,
  pointsFrom,
  priorityFrom,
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
 * Issues from a Jira Cloud project, through Jira's REST API (version 3)
 * with the person's email and an API token, sent as basic auth for this
 * import alone. Only a site on atlassian.net is asked, over https, so the
 * server never reaches an address of someone's choosing. Each issue is
 * keyed by its site and id, so a rerun adds only what is not here yet.
 */

const NAME = 'Jira';
/** Issues a page; Jira gives at most this many with the fields asked for. */
const PAGE = 100;
const PAGES_MAX = Math.ceil(REMOTE_IMPORT_MAX_ISSUES / PAGE);
const SITE_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const BAD_REQUEST = 'Jira could not read that. Check the project key.';

/**
 * A Jira Cloud site's address from what the person typed: `acme.atlassian.net`
 * or any https address on it (a board's page will do). Null for anything
 * else: another host, http, a port, a name and password in it.
 */
export function jiraSite(input: string): string | null {
  const typed = input.trim();
  if (!typed || typed.length > 300) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(typed) ? typed : `https://${typed}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.port !== '' || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (!host.endsWith('.atlassian.net')) return null;
  const label = host.slice(0, -'.atlassian.net'.length);
  return SITE_LABEL.test(label) ? `https://${host}` : null;
}

export type JiraAccess = { site: string; email: string; apiToken: string };

const headersOf = (access: JiraAccess) => ({
  authorization: `Basic ${Buffer.from(`${access.email}:${access.apiToken}`).toString('base64')}`,
  accept: 'application/json',
  'content-type': 'application/json',
  'user-agent': 'robis-import',
});

const ask = (access: JiraAccess, fetcher: Fetch, path: string, body?: object) =>
  askJson(
    fetcher,
    NAME,
    `${access.site}${path}`,
    {
      method: body ? 'POST' : 'GET',
      headers: headersOf(access),
      ...(body ? { body: JSON.stringify(body) } : {}),
    },
    BAD_REQUEST,
  );

/** The JQL for a project's issues; the key is checked to be letters, digits and underscores. */
const jqlFor = (projectKey: string) => `project = "${projectKey}" ORDER BY created ASC`;

const nameOf = z.object({ name: z.string() }).nullable().optional();
const linkedIssue = z.object({ id: z.string() }).nullable().optional();

export const jiraIssueSchema = z.object({
  id: z.string().min(1),
  key: z.string().optional(),
  fields: z.looseObject({
    summary: z.string().nullable().optional(),
    description: z.unknown().optional(),
    status: z
      .object({
        name: z.string(),
        statusCategory: z.object({ key: z.string() }).nullable().optional(),
      })
      .nullable()
      .optional(),
    resolution: nameOf,
    priority: nameOf,
    labels: z.array(z.string()).nullable().optional(),
    issuetype: nameOf,
    assignee: z.object({ emailAddress: z.string().nullable().optional() }).nullable().optional(),
    duedate: z.string().nullable().optional(),
    parent: linkedIssue,
    issuelinks: z
      .array(
        z.object({
          type: z.object({ name: z.string().optional(), outward: z.string().optional() }),
          outwardIssue: linkedIssue,
        }),
      )
      .nullable()
      .optional(),
    comment: z
      .object({
        comments: z.array(
          z.object({
            body: z.unknown().optional(),
            created: z.string().nullable().optional(),
            author: z
              .object({ displayName: z.string().nullable().optional() })
              .nullable()
              .optional(),
          }),
        ),
      })
      .nullable()
      .optional(),
  }),
});
export type JiraIssue = z.infer<typeof jiraIssueSchema>;

/** Resolutions that mean it was closed without being done. */
const NOT_DONE = new Set([
  "won't do",
  "won't fix",
  'wont do',
  'wont fix',
  'duplicate',
  'cannot reproduce',
  'declined',
  'abandoned',
]);

/** Jira's status category (to do, in progress, done) as this app's; done without doing it is cancelled. */
export function jiraStatus(
  category: string | null | undefined,
  resolution?: string | null,
): IssueStatus {
  if (category === 'indeterminate') return 'IN_PROGRESS';
  if (category !== 'done') return 'TODO';
  return resolution && NOT_DONE.has(resolution.trim().toLowerCase().replace('’', "'"))
    ? 'CANCELED'
    : 'DONE';
}

const PRIORITIES: Record<string, IssuePriority> = {
  highest: 'URGENT',
  blocker: 'URGENT',
  critical: 'URGENT',
  high: 'HIGH',
  major: 'HIGH',
  medium: 'MEDIUM',
  low: 'LOW',
  minor: 'LOW',
  lowest: 'LOW',
  trivial: 'LOW',
};

/** Jira's priority by name (its own five and the older Blocker to Trivial) as this app's. */
export function jiraPriority(name: string | null | undefined): IssuePriority {
  if (!name) return 'NONE';
  return PRIORITIES[name.trim().toLowerCase()] ?? priorityFrom(name);
}

/** One Jira issue as it comes in; `site` keeps two sites' issues apart, `pointsField` is its story points. */
export function jiraIssueFrom(
  issue: JiraIssue,
  site: string,
  pointsField: string | null = null,
): ImportedIssue {
  const host = new URL(site).hostname;
  const keyOf = (id: string) => sourceKey('jira', `${host}:${id}`);
  const { fields } = issue;
  const links = fields.issuelinks ?? [];
  const linked = (word: string) =>
    links.flatMap((link) => {
      const kind = (link.type.outward ?? link.type.name ?? '').toLowerCase();
      return kind.startsWith(word) && link.outwardIssue ? [keyOf(link.outwardIssue.id)] : [];
    });
  const comments = (fields.comment?.comments ?? [])
    .slice(0, REMOTE_COMMENTS_PER_ISSUE)
    .map((c) => ({ ...c, text: adfToText(c.body) }))
    .filter((c) => c.text)
    .map((c) => originally(c.author?.displayName, c.created, c.text));
  return {
    key: keyOf(issue.id),
    title: fields.summary?.trim() || issue.key || 'Untitled',
    description: adfToText(fields.description) || null,
    status: jiraStatus(fields.status?.statusCategory?.key, fields.resolution?.name),
    // Matched to one of the board's own statuses of that name, never made.
    state: fields.status?.name ? { name: fields.status.name, colour: null } : null,
    priority: jiraPriority(fields.priority?.name),
    labels: (fields.labels ?? []).map((name) => ({ name, colour: null })),
    // Jira's issue type, Bug or Story, matched to a type here by name.
    type: fields.issuetype?.name?.trim() || null,
    comments,
    assigneeEmail: fields.assignee?.emailAddress?.trim().toLowerCase() || null,
    dueOn: dayFrom(fields.duedate),
    estimatePoints: pointsField
      ? pointsFrom((fields as Record<string, unknown>)[pointsField])
      : null,
    parentKey: fields.parent ? keyOf(fields.parent.id) : null,
    blocksKeys: linked('block'),
    relatedKeys: linked('relate'),
  };
}

const fieldsSchema = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    schema: z.object({ type: z.string().optional() }).optional(),
  }),
);

/** The id of the site's numeric story points field, if it has one. */
export function storyPointsField(raw: unknown): string | null {
  const parsed = fieldsSchema.safeParse(raw);
  if (!parsed.success) return null;
  const named = ['story points', 'story point estimate'];
  return (
    parsed.data.find(
      (field) => named.includes(field.name.trim().toLowerCase()) && field.schema?.type === 'number',
    )?.id ?? null
  );
}

const projectSchema = z.object({ key: z.string(), name: z.string() });

/** The project and about how many issues it has, before anything is brought. */
export async function jiraPreview(access: JiraAccess, projectKey: string, fetcher: Fetch = fetch) {
  const project = projectSchema.safeParse(
    await ask(access, fetcher, `/rest/api/3/project/${encodeURIComponent(projectKey)}`),
  );
  if (!project.success) throw new RemoteRefused('Jira found no such project.', 404);
  const counted = z.object({ count: z.number().int().nonnegative() }).safeParse(
    await ask(access, fetcher, '/rest/api/3/search/approximate-count', {
      jql: jqlFor(project.data.key),
    }),
  );
  return {
    key: project.data.key,
    name: project.data.name,
    issues: counted.success ? counted.data.count : 0,
  };
}

const pageSchema = z.object({
  issues: z.array(z.unknown()),
  nextPageToken: z.string().nullable().optional(),
  isLast: z.boolean().optional(),
});

/** Every issue of a project, up to the most an import reads, oldest first. */
export async function jiraIssues(
  access: JiraAccess,
  projectKey: string,
  fetcher: Fetch = fetch,
): Promise<{ issues: ImportedIssue[]; problems: ImportProblem[] }> {
  const pointsField = storyPointsField(await ask(access, fetcher, '/rest/api/3/field'));
  const fields = [
    'summary',
    'description',
    'status',
    'resolution',
    'priority',
    'labels',
    'issuetype',
    'assignee',
    'duedate',
    'parent',
    'issuelinks',
    'comment',
    'created',
    ...(pointsField ? [pointsField] : []),
  ];
  const raw: unknown[] = [];
  let nextPageToken: string | undefined;
  let more = true;
  for (let page = 0; more && page < PAGES_MAX; page++) {
    const parsed = pageSchema.safeParse(
      await ask(access, fetcher, '/rest/api/3/search/jql', {
        jql: jqlFor(projectKey),
        maxResults: PAGE,
        fields,
        ...(nextPageToken ? { nextPageToken } : {}),
      }),
    );
    if (!parsed.success) throw new RemoteRefused(BAD_REQUEST, 400);
    raw.push(...parsed.data.issues);
    nextPageToken = parsed.data.nextPageToken ?? undefined;
    more = Boolean(nextPageToken) && parsed.data.isLast !== true;
  }
  const problems: ImportProblem[] = [];
  const issues: ImportedIssue[] = [];
  for (const [i, row] of raw.slice(0, REMOTE_IMPORT_MAX_ISSUES).entries()) {
    const parsed = jiraIssueSchema.safeParse(row);
    if (parsed.success) issues.push(jiraIssueFrom(parsed.data, access.site, pointsField));
    else if (problems.length < PROBLEMS_KEPT)
      problems.push({ row: i + 1, reason: 'Unreadable issue' });
  }
  if (more && problems.length < PROBLEMS_KEPT) {
    problems.push({
      row: REMOTE_IMPORT_MAX_ISSUES,
      reason: `The project has more than ${REMOTE_IMPORT_MAX_ISSUES} issues; the oldest were brought.`,
    });
  }
  return { issues, problems };
}
