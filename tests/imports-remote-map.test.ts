import { describe, expect, test } from 'bun:test';
import { adfToText } from '@robis/api/imports-adf';
import { csvComment, csvIssues } from '@robis/api/imports-csv';
import {
  jiraIssueFrom,
  jiraIssues,
  jiraPriority,
  jiraSite,
  jiraStatus,
  storyPointsField,
} from '@robis/api/imports-jira';
import {
  linearIssueFrom,
  linearIssues,
  linearPriority,
  linearStatus,
  linearTeams,
} from '@robis/api/imports-linear';
import { dayFrom, originally, pointsFrom, sourceKey } from '@robis/api/imports-model';
import { RemoteRefused, unmatchedPeople } from '@robis/api/imports-remote';
import { API_LOG_FORMAT } from '@robis/telemetry/log';
import { importSummary } from '@robis/web/features/imports/import-words.ts';
import Fastify from 'fastify';

/**
 * Importing straight from Linear and Jira, without a database: each
 * tracker's issue as it comes in, Jira's rich text as plain text, the
 * status and priority maps, the check that keeps requests on Jira Cloud's
 * own addresses, paging with the tracker answered by hand, the CSV exports
 * of both, and the key kept out of the logs.
 */

type Asked = { url: string; init: RequestInit };

/** A tracker answered from a list of bodies, one a request, recording what was asked. */
function tracker(bodies: unknown[], status = 200) {
  const asked: Asked[] = [];
  const fetcher = async (url: string, init: RequestInit) => {
    asked.push({ url, init });
    const body = bodies[Math.min(asked.length - 1, bodies.length - 1)];
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  };
  return { asked, fetcher };
}

const header = (init: RequestInit, name: string) => new Headers(init.headers).get(name);

describe('Jira rich text as plain text', () => {
  test('paragraphs, headings, lists, code, mentions, links and tables read plainly', () => {
    const doc = {
      type: 'doc',
      version: 1,
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Steps' }] },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Ask ' },
            { type: 'mention', attrs: { id: 'abc', text: '@Ana' } },
            { type: 'text', text: ' first' },
            { type: 'hardBreak' },
            {
              type: 'text',
              text: 'the guide',
              marks: [{ type: 'link', attrs: { href: 'https://example.com/guide' } }],
            },
          ],
        },
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [
                { type: 'paragraph', content: [{ type: 'text', text: 'Open the menu' }] },
                {
                  type: 'orderedList',
                  attrs: { order: 3 },
                  content: [
                    {
                      type: 'listItem',
                      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Tap' }] }],
                    },
                  ],
                },
              ],
            },
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Close it' }] }],
            },
          ],
        },
        { type: 'codeBlock', content: [{ type: 'text', text: 'npm test\nnpm run build' }] },
        { type: 'mediaSingle', content: [{ type: 'media', attrs: { id: 'picture' } }] },
        {
          type: 'table',
          content: [
            {
              type: 'tableRow',
              content: [
                {
                  type: 'tableHeader',
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Phone' }] }],
                },
                {
                  type: 'tableCell',
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Broken' }] }],
                },
              ],
            },
          ],
        },
        { type: 'rule' },
        {
          type: 'paragraph',
          content: [
            { type: 'emoji', attrs: { shortName: ':smile:', text: '😄' } },
            { type: 'text', text: ' by ' },
            { type: 'date', attrs: { timestamp: '1767225600000' } },
          ],
        },
      ],
    };
    expect(adfToText(doc)).toBe(
      [
        'Steps',
        'Ask @Ana first\nthe guide (https://example.com/guide)',
        '- Open the menu\n  3. Tap\n- Close it',
        'npm test\nnpm run build',
        'Phone | Broken',
        '---',
        '😄 by 2026-01-01',
      ].join('\n\n'),
    );
  });

  test('a quote, a task list, an unknown node and an empty document', () => {
    expect(
      adfToText({
        type: 'doc',
        content: [
          {
            type: 'blockquote',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Said' }] }],
          },
          {
            type: 'taskList',
            content: [{ type: 'taskItem', content: [{ type: 'text', text: 'Check' }] }],
          },
          { type: 'somethingNew', content: [{ type: 'text', text: 'Still read' }] },
        ],
      }),
    ).toBe('> Said\n\n- Check\n\nStill read');
    expect(adfToText({ type: 'doc', content: [] })).toBe('');
  });

  test('anything that is not a document gives nothing, a string itself, and depth stops', () => {
    expect(adfToText(null)).toBe('');
    expect(adfToText(42)).toBe('');
    expect(adfToText('  plain  ')).toBe('plain');
    expect(adfToText({ type: 'doc', content: 'not a list' })).toBe('');
    let deep: Record<string, unknown> = { type: 'text', text: 'bottom' };
    for (let i = 0; i < 5000; i++) deep = { type: 'paragraph', content: [deep] };
    expect(() => adfToText({ type: 'doc', content: [deep] })).not.toThrow();
  });
});

describe('the small maps', () => {
  test('Linear states and priorities', () => {
    expect(linearStatus('backlog')).toBe('TODO');
    expect(linearStatus('unstarted')).toBe('TODO');
    expect(linearStatus('triage')).toBe('TODO');
    expect(linearStatus('started')).toBe('IN_PROGRESS');
    expect(linearStatus('completed')).toBe('DONE');
    expect(linearStatus('canceled')).toBe('CANCELED');
    expect(linearStatus('duplicate')).toBe('CANCELED');
    expect(linearStatus(undefined)).toBe('TODO');
    expect([0, 1, 2, 3, 4, 9, null].map(linearPriority)).toEqual([
      'NONE',
      'URGENT',
      'HIGH',
      'MEDIUM',
      'LOW',
      'NONE',
      'NONE',
    ]);
  });

  test('Jira status categories, resolutions and priorities', () => {
    expect(jiraStatus('new')).toBe('TODO');
    expect(jiraStatus('indeterminate')).toBe('IN_PROGRESS');
    expect(jiraStatus('done')).toBe('DONE');
    expect(jiraStatus('done', 'Done')).toBe('DONE');
    expect(jiraStatus('done', "Won't Do")).toBe('CANCELED');
    expect(jiraStatus('done', 'Won’t Fix')).toBe('CANCELED');
    expect(jiraStatus('undefined')).toBe('TODO');
    expect(
      [
        'Highest',
        'High',
        'Medium',
        'Low',
        'Lowest',
        'Blocker',
        'Major',
        'Trivial',
        'Odd',
        null,
      ].map(jiraPriority),
    ).toEqual(['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'LOW', 'URGENT', 'HIGH', 'LOW', 'NONE', 'NONE']);
  });

  test('points, days and the first line of a comment', () => {
    expect([1, 2, 3, 4, 5, 6, 8, 13, 21, 0.5, 0, -1, null, 'x', '3'].map(pointsFrom)).toEqual([
      1,
      2,
      3,
      5,
      5,
      8,
      8,
      13,
      13,
      1,
      null,
      null,
      null,
      null,
      3,
    ]);
    expect(dayFrom('2026-03-01')).toBe('2026-03-01');
    expect(dayFrom('2026-03-01T10:00:00.000+0100')).toBe('2026-03-01');
    expect(dayFrom('2026-02-30')).toBeNull();
    expect(dayFrom('01/03/2026')).toBeNull();
    expect(dayFrom(undefined)).toBeNull();
    expect(originally('Ana Silva', '2026-03-01T09:00:00Z', ' Looks good ')).toBe(
      'Originally by Ana Silva on 2026-03-01\n\nLooks good',
    );
    expect(originally(null, null, 'Hi')).toBe('Originally by someone\n\nHi');
  });

  test('people not matched are counted once each, members never', () => {
    const members = new Map([['ana@example.com', 'u1']]);
    const issue = (assigneeEmail: string | null) => ({
      key: 'k',
      title: 't',
      description: null,
      status: 'TODO' as const,
      priority: 'NONE' as const,
      labels: [],
      comments: [],
      assigneeEmail,
    });
    expect(
      unmatchedPeople(
        [issue('ana@example.com'), issue('bo@example.com'), issue('BO@example.com'), issue(null)],
        members,
      ),
    ).toBe(1);
  });
});

describe('a Jira site address', () => {
  test('Jira Cloud addresses are taken, as typed or as a page on them', () => {
    expect(jiraSite('acme.atlassian.net')).toBe('https://acme.atlassian.net');
    expect(jiraSite(' https://Acme-Team.atlassian.net/jira/software/projects/ABC ')).toBe(
      'https://acme-team.atlassian.net',
    );
  });

  test('anything that could reach another host is refused', () => {
    for (const typed of [
      'http://acme.atlassian.net',
      'https://acme.atlassian.net.evil.example',
      'https://evil.example/acme.atlassian.net',
      'https://atlassian.net',
      'https://a.b.atlassian.net',
      'https://user:pass@acme.atlassian.net',
      'https://acme.atlassian.net:8443',
      'https://127.0.0.1',
      'https://localhost',
      'ftp://acme.atlassian.net',
      'https://-acme.atlassian.net',
      'javascript:alert(1)',
      '',
    ]) {
      expect(jiraSite(typed)).toBeNull();
    }
  });
});

const linearFixture = {
  id: 'lin-2',
  identifier: 'ENG-2',
  title: '  Menu overlaps the header ',
  description: '## Steps\n\n- Open on a phone',
  priority: 2,
  estimate: 4,
  dueDate: '2026-04-10',
  createdAt: '2026-01-02T10:00:00.000Z',
  state: { name: 'In Review', type: 'started' },
  assignee: { email: 'Ana@Example.com' },
  parent: { id: 'lin-1' },
  labels: { nodes: [{ name: 'bug' }, { name: 'ui' }] },
  comments: {
    nodes: [
      { body: 'Fixed on the branch', createdAt: '2026-01-04T08:00:00Z', user: { name: 'Bo' } },
      { body: 'Seen on Safari', createdAt: '2026-01-03T08:00:00Z', user: { name: 'Ana' } },
      { body: '   ', createdAt: '2026-01-05T08:00:00Z', user: null },
    ],
  },
  relations: {
    nodes: [
      { type: 'blocks', relatedIssue: { id: 'lin-3' } },
      { type: 'related', relatedIssue: { id: 'lin-4' } },
      { type: 'duplicate', relatedIssue: { id: 'lin-5' } },
    ],
  },
};

describe('a Linear issue', () => {
  test('comes in with everything it carries', () => {
    expect(linearIssueFrom(linearFixture)).toEqual({
      key: sourceKey('linear', 'lin-2'),
      title: 'Menu overlaps the header',
      description: '## Steps\n\n- Open on a phone',
      status: 'IN_PROGRESS',
      state: { name: 'In Review', colour: null },
      priority: 'HIGH',
      labels: [
        { name: 'bug', colour: null },
        { name: 'ui', colour: null },
      ],
      comments: [
        'Originally by Ana on 2026-01-03\n\nSeen on Safari',
        'Originally by Bo on 2026-01-04\n\nFixed on the branch',
      ],
      assigneeEmail: 'ana@example.com',
      dueOn: '2026-04-10',
      estimatePoints: 5,
      parentKey: sourceKey('linear', 'lin-1'),
      blocksKeys: [sourceKey('linear', 'lin-3')],
      relatedKeys: [sourceKey('linear', 'lin-4')],
      type: 'Bug',
    });
  });

  test('with almost nothing, still comes in', () => {
    const bare = linearIssueFrom({ id: 'x', identifier: 'ENG-9', title: ' ' });
    expect(bare).toMatchObject({
      title: 'ENG-9',
      description: null,
      status: 'TODO',
      priority: 'NONE',
      state: null,
      assigneeEmail: null,
      dueOn: null,
      estimatePoints: null,
      parentKey: null,
      blocksKeys: [],
      relatedKeys: [],
      comments: [],
      type: null,
    });
  });

  test('pages are followed with the key as it is, oldest first, at the fixed address', async () => {
    const page = (nodes: unknown[], endCursor: string | null, hasNextPage: boolean) => ({
      data: { team: { issues: { pageInfo: { hasNextPage, endCursor }, nodes } } },
    });
    const { asked, fetcher } = tracker([
      page([linearFixture, { id: 'broken' }], 'c1', true),
      page(
        [{ ...linearFixture, id: 'lin-1', title: 'Older', createdAt: '2025-12-01T00:00:00Z' }],
        null,
        false,
      ),
    ]);
    const read = await linearIssues('lin_api_secret', 'team-1', fetcher);
    expect(read.issues.map((issue) => issue.title)).toEqual(['Older', 'Menu overlaps the header']);
    expect(read.problems).toEqual([{ row: 2, reason: 'Unreadable issue' }]);
    expect(asked).toHaveLength(2);
    for (const { url, init } of asked) {
      expect(url).toBe('https://api.linear.app/graphql');
      expect(header(init, 'authorization')).toBe('lin_api_secret');
      expect(init.redirect).toBe('error');
    }
    const second = JSON.parse(String(asked[1]!.init.body));
    expect(second.variables).toEqual({ team: 'team-1', after: 'c1' });
  });

  test('teams come with their counts; errors and refusals are plain, without the key', async () => {
    const teams = tracker([
      { data: { teams: { nodes: [{ id: 't1', name: 'Web', key: 'WEB', issueCount: 12 }] } } },
    ]);
    expect(await linearTeams('lin_api_secret', teams.fetcher)).toEqual([
      { id: 't1', name: 'Web', key: 'WEB', issues: 12 },
    ]);
    const errors = tracker([{ errors: [{ message: 'Authentication required' }] }]);
    const refused = await linearTeams('lin_api_secret', errors.fetcher).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(RemoteRefused);
    expect((refused as Error).message).not.toContain('lin_api_secret');
    const limited = tracker([{}], 429);
    expect(
      ((await linearTeams('k', limited.fetcher).catch((e: unknown) => e)) as RemoteRefused).status,
    ).toBe(429);
  });
});

const jiraFixture = {
  id: '10002',
  key: 'ABC-2',
  fields: {
    summary: 'Checkout fails',
    description: {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'On step two' }] }],
    },
    status: { name: 'Code Review', statusCategory: { key: 'indeterminate' } },
    resolution: null,
    priority: { name: 'Highest' },
    issuetype: { name: 'Bug' },
    labels: ['payments', 'bug'],
    assignee: { emailAddress: 'Bo@Example.com', displayName: 'Bo' },
    duedate: '2026-05-01',
    parent: { id: '10001', key: 'ABC-1' },
    issuelinks: [
      {
        type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
        outwardIssue: { id: '10003', key: 'ABC-3' },
      },
      {
        type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
        inwardIssue: { id: '10004', key: 'ABC-4' },
      },
      {
        type: { name: 'Relates', inward: 'relates to', outward: 'relates to' },
        outwardIssue: { id: '10005', key: 'ABC-5' },
      },
    ],
    comment: {
      comments: [
        {
          author: { displayName: 'Ana' },
          created: '2026-01-03T10:00:00.000+0000',
          body: {
            type: 'doc',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Seen it' }] }],
          },
        },
      ],
    },
    customfield_10016: 3,
  },
};

describe('a Jira issue', () => {
  const site = 'https://acme.atlassian.net';
  const keyOf = (id: string) => sourceKey('jira', `acme.atlassian.net:${id}`);

  test('comes in with everything it carries', () => {
    expect(jiraIssueFrom(jiraFixture, site, 'customfield_10016')).toEqual({
      key: keyOf('10002'),
      title: 'Checkout fails',
      description: 'On step two',
      status: 'IN_PROGRESS',
      state: { name: 'Code Review', colour: null },
      priority: 'URGENT',
      labels: [
        { name: 'payments', colour: null },
        { name: 'bug', colour: null },
      ],
      comments: ['Originally by Ana on 2026-01-03\n\nSeen it'],
      assigneeEmail: 'bo@example.com',
      dueOn: '2026-05-01',
      estimatePoints: 3,
      parentKey: keyOf('10001'),
      blocksKeys: [keyOf('10003')],
      relatedKeys: [keyOf('10005')],
      type: 'Bug',
    });
  });

  test('without a story points field, no estimate; a bare one still comes in', () => {
    expect(jiraIssueFrom(jiraFixture, site).estimatePoints).toBeNull();
    expect(jiraIssueFrom({ id: '7', key: 'ABC-7', fields: {} }, site)).toMatchObject({
      title: 'ABC-7',
      description: null,
      status: 'TODO',
      priority: 'NONE',
      comments: [],
    });
  });

  test('the story points field is found only when it holds numbers', () => {
    expect(
      storyPointsField([
        { id: 'summary', name: 'Summary', schema: { type: 'string' } },
        { id: 'customfield_1', name: 'Story Points', schema: { type: 'string' } },
        { id: 'customfield_2', name: 'Story point estimate', schema: { type: 'number' } },
      ]),
    ).toBe('customfield_2');
    expect(storyPointsField([{ id: 'summary', name: 'Summary' }])).toBeNull();
    expect(storyPointsField({ not: 'a list' })).toBeNull();
  });

  test('pages are followed with basic auth on the site checked, and the project quoted', async () => {
    const { asked, fetcher } = tracker([
      [{ id: 'customfield_10016', name: 'Story Points', schema: { type: 'number' } }],
      { issues: [jiraFixture], nextPageToken: 'next-1', isLast: false },
      { issues: [{ ...jiraFixture, id: '10009' }, { nope: true }], isLast: true },
    ]);
    const access = { site, email: 'me@example.com', apiToken: 'atl-token' };
    const read = await jiraIssues(access, 'ABC', fetcher);
    expect(read.issues.map((issue) => issue.key)).toEqual([keyOf('10002'), keyOf('10009')]);
    expect(read.issues[0]!.estimatePoints).toBe(3);
    expect(read.problems).toEqual([{ row: 3, reason: 'Unreadable issue' }]);
    expect(asked.map((a) => a.url)).toEqual([
      `${site}/rest/api/3/field`,
      `${site}/rest/api/3/search/jql`,
      `${site}/rest/api/3/search/jql`,
    ]);
    const basic = `Basic ${Buffer.from('me@example.com:atl-token').toString('base64')}`;
    for (const { init } of asked) {
      expect(header(init, 'authorization')).toBe(basic);
      expect(init.redirect).toBe('error');
    }
    const first = JSON.parse(String(asked[1]!.init.body));
    expect(first.jql).toBe('project = "ABC" ORDER BY created ASC');
    expect(first.fields).toContain('customfield_10016');
    expect(JSON.parse(String(asked[2]!.init.body)).nextPageToken).toBe('next-1');
  });

  test('a refused token is said plainly, never repeated back', async () => {
    const { fetcher } = tracker([{}], 401);
    const refused = await jiraIssues(
      { site, email: 'me@example.com', apiToken: 'atl-token' },
      'ABC',
      fetcher,
    ).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(RemoteRefused);
    expect((refused as RemoteRefused).status).toBe(401);
    expect((refused as Error).message).not.toContain('atl-token');
  });
});

describe('a tracker’s CSV export', () => {
  test('Jira’s reads its key, status category, repeated labels and comments, and due day', () => {
    const csv = [
      'Summary,Issue key,Issue id,Status,Status Category,Priority,Labels,Labels,Comment,Comment,Due date',
      'Checkout fails,ABC-2,10002,Code Review,In Progress,Highest,payments,bug,"03/Jan/26 10:00 AM;5b10ac;Seen it; twice",,2026-05-01',
    ].join('\n');
    const { issues, problems } = csvIssues(csv);
    expect(problems).toEqual([]);
    expect(issues).toEqual([
      {
        key: sourceKey('csv', 'ABC-2'),
        title: 'Checkout fails',
        description: null,
        status: 'IN_PROGRESS',
        priority: 'URGENT',
        labels: [
          { name: 'payments', colour: null },
          { name: 'bug', colour: null },
        ],
        comments: ['Originally on 03/Jan/26 10:00 AM\n\nSeen it; twice'],
        dueOn: '2026-05-01',
      },
    ]);
  });

  test('Linear’s reads as it is, no priority as none', () => {
    const csv = [
      'ID,Team,Title,Description,Status,Estimate,Priority,Labels,Due Date',
      'ENG-1,Web,Add a dark theme,,Backlog,3,No priority,"ui, theme",',
      'ENG-2,Web,Ship it,Soon,Done,,Urgent,,2026-02-01',
    ].join('\n');
    const { issues } = csvIssues(csv);
    expect(
      issues.map((i) => [i.key, i.status, i.priority, i.labels.map((l) => l.name), i.dueOn]),
    ).toEqual([
      [sourceKey('csv', 'ENG-1'), 'TODO', 'NONE', ['ui', 'theme'], undefined],
      [sourceKey('csv', 'ENG-2'), 'DONE', 'URGENT', [], '2026-02-01'],
    ]);
  });

  test('a comment that is not in Jira’s form is kept as written', () => {
    expect(csvComment('Fixed in 2.1; see notes; ok')).toBe('Fixed in 2.1; see notes; ok');
    expect(csvComment('Plain words')).toBe('Plain words');
  });
});

describe('the logs', () => {
  test('never hold a key, a token or a password, wherever it sits', () => {
    const lines: string[] = [];
    const app = Fastify({
      logger: { ...API_LOG_FORMAT, stream: { write: (line: string) => lines.push(line) } },
    });
    app.log.info(
      { apiKey: 'lin_api_secret', body: { apiToken: 'atl-token', site: 'acme.atlassian.net' } },
      'asked',
    );
    const line = lines.join('');
    expect(line).not.toContain('lin_api_secret');
    expect(line).not.toContain('atl-token');
    expect(line).toContain('acme.atlassian.net');
    expect(line).toContain('[redacted]');
  });
});

describe('what an import from a tracker says it did', () => {
  const counts = { found: 3, created: 3, skipped: 0, labelsCreated: 0, comments: 0 };
  test('links and people left unassigned, in both languages', () => {
    expect(importSummary({ ...counts, linked: 2, peopleNotMatched: 1 })).toBe(
      '3 of 3 issues added, 2 links between issues, 1 person not in this workspace, left unassigned.',
    );
    expect(importSummary({ ...counts, linked: 1, peopleNotMatched: 2 }, 'es')).toBe(
      '3 de 3 tareas añadidas, 1 vínculo entre tareas, 2 personas que no están en este espacio, sin asignar.',
    );
    expect(importSummary({ ...counts, linked: 0, peopleNotMatched: 0 })).toBe(
      '3 of 3 issues added.',
    );
  });
});
