import { plainExcerpt } from '@robis/shared';
import { type SQL, sql } from 'drizzle-orm';
import { boardVisibleTo } from './board-access.ts';
import type { Executor } from './index.ts';
import { closedStatusList } from './issue-state.ts';
import { type SearchScope, scopeNarrows } from './search-scope.ts';

/**
 * Full-text search across a workspace.
 *
 * Postgres rather than a dedicated engine. What that buys: results are read
 * from the same transaction that wrote them, so a freshly created issue is
 * findable immediately and there is no indexing pipeline to fall behind, fail
 * silently, or reconcile after a restore. The index is a stored generated
 * column, so it cannot drift from the row.
 *
 * What it costs: no fuzzy matching or typo tolerance, English-only stemming as
 * configured, and ranking that is far less tunable than a purpose-built
 * engine. Those are the reasons to reach for one -- not the word "search".
 */

export type HighlightPart = { text: string; match: boolean };

export type SearchKind =
  | 'issue'
  | 'document'
  | 'comment'
  | 'message'
  | 'thread'
  | 'reply'
  | 'meeting';

/*
 * The headline marks matches with two control characters, and the same two
 * are stripped from the text before it is excerpted, so only Postgres can
 * put them there. Nobody types them, and they are not markup.
 */
const START = '\u0002';
const STOP = '\u0003';
export const HEADLINE_OPTIONS = `StartSel=${START}, StopSel=${STOP}, MaxFragments=1, MaxWords=24, MinWords=8`;

/** The two marks a headline uses, to strip from text before it is excerpted. */
export const HEADLINE_MARKS = START + STOP;

/** Kinds whose words may carry light formatting, taken off their excerpt so no `**` shows. */
const FORMATTED: ReadonlySet<SearchKind> = new Set(['message', 'comment']);

/** A headline split into its plain and matched pieces. */
export function headlineParts(headline: string): HighlightPart[] {
  const parts: HighlightPart[] = [];
  for (const [index, piece] of headline.split(new RegExp(`[${START}${STOP}]`)).entries()) {
    // Split pieces alternate: outside, inside, outside, ... a match.
    if (piece) parts.push({ text: piece, match: index % 2 === 1 });
  }
  return parts;
}

export type SearchHit = {
  kind: SearchKind;
  id: string;
  title: string;
  /**
   * An excerpt in plain text pieces, the matched terms marked. Built from
   * the headline's own delimiters rather than markup, so nothing in the text
   * can pose as a match and nothing needs decoding. (Postgres leaves
   * anything tag-shaped out of an excerpt.)
   */
  parts: HighlightPart[];
  rank: number;
  /** Where to navigate. Comments point at the issue that holds them. */
  issueId: string | null;
  projectId: string | null;
  /** The room a message is in. */
  channelId: string | null;
  /** The thread a thread hit is, or a reply is in. */
  threadId: string | null;
};

/** The last word, plain letters and digits, right at the end of what was typed. */
const TYPED_WORD = /(^|\s)([\p{L}\p{N}]+)$/u;
/**
 * Shorter than this, a prefix would walk most of the index (every word
 * starting "a") for little narrowing; such a word must be typed whole.
 */
const MIN_PREFIX = 3;
/** An "or" anywhere: the parser joins its neighbours, and an appended prefix would undo that. */
const OR_WORD = /(^|\s)or(\s|$)/i;

/**
 * Split off the word still being typed (C2), so it can match as a prefix:
 * searches run on every pause, and "pipe" should already find "pipeline".
 * Only plain letters and digits, so nothing typed becomes a tsquery
 * operator; not after a space (the word is finished), inside an open quote
 * (a phrase is being typed), after a minus (an exclusion is exact), in a
 * query with "or" in it, or for a word under three letters.
 */
function typedPrefix(query: string): { head: string; prefix: string | null } {
  const whole = { head: query.trim(), prefix: null };
  const word = TYPED_WORD.exec(query.trimStart())?.[2];
  if (!word || word.length < MIN_PREFIX || OR_WORD.test(query)) return whole;
  const head = query.trimStart().slice(0, -word.length).trim();
  const openQuote = (head.match(/"/g)?.length ?? 0) % 2 === 1;
  return openQuote ? whole : { head, prefix: word };
}

/** How much of the text a hit found by filters alone shows: there are no matched words to centre on. */
const EXCERPT_CHARS = 200;

/** The columns of one kind's table that the filters read. */
type ScopeColumns = {
  author: SQL;
  created: SQL;
  channel?: SQL;
  project?: SQL;
  assignee?: SQL;
  status?: SQL;
};

const idList = (ids: readonly string[]) =>
  sql`(${sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  )})`;

/**
 * The conditions a scope puts on one kind, every value a parameter; null
 * when the scope asks for something this kind does not have (a room of an
 * issue, an assignee of a message), so the kind is left out altogether.
 */
function scopeConditions(scope: SearchScope, columns: ScopeColumns): SQL[] | null {
  const conditions: SQL[] = [];
  const within = (column: SQL | undefined, ids: readonly string[] | undefined) => {
    if (!ids) return true;
    if (!column) return false;
    conditions.push(sql`${column} in ${idList(ids)}`);
    return true;
  };
  if (
    !within(columns.author, scope.authorIds) ||
    !within(columns.channel, scope.channelIds) ||
    !within(columns.project, scope.projectIds) ||
    !within(columns.assignee, scope.assigneeIds)
  ) {
    return null;
  }
  if (scope.states) {
    if (!columns.status) return null;
    const status = columns.status;
    const each = scope.states.map((state) =>
      state === 'open' ? sql`${status} not in ${closedStatusList}` : sql`${status} = 'DONE'`,
    );
    conditions.push(sql`(${sql.join(each, sql` or `)})`);
  }
  if (scope.createdFrom) {
    conditions.push(sql`${columns.created} >= ${scope.createdFrom.toISOString()}::timestamptz`);
  }
  if (scope.createdUntil) {
    conditions.push(sql`${columns.created} < ${scope.createdUntil.toISOString()}::timestamptz`);
  }
  return conditions;
}

/** What every branch needs to say how it matches and ranks. */
type BranchContext = {
  workspaceId: string;
  viewerId: string;
  /** Whether there are words to match, or only filters. */
  words: boolean;
  scope: SearchScope;
  limit: number;
};

/** Matches the words, or everything when there are only filters. */
const matches = (context: BranchContext, vector: SQL) =>
  context.words ? sql`${vector} @@ q.query` : sql`true`;

/**
 * The rank, weighted by kind; with only filters every hit ranks the same
 * and the newest come first. Weights are constants of this file, never input.
 */
const ranked = (context: BranchContext, vector: SQL, weight: number) =>
  context.words ? sql`ts_rank(${vector}, q.query) * ${sql.raw(String(weight))}` : sql`0::real`;

/** The text an excerpt is made from: the body where the words are, else the title. */
const sourceOf = (context: BranchContext, body: SQL, title: SQL) =>
  context.words
    ? sql`case when to_tsvector('english', coalesce(${body}, '')) @@ q.query then ${body} else ${title} end`
    : sql`coalesce(nullif(${body}, ''), ${title})`;

type BranchParts = {
  kind: SearchKind;
  title: SQL;
  source: SQL;
  vector: SQL;
  weight: number;
  issueId?: SQL;
  projectId?: SQL;
  channelId?: SQL;
  threadId?: SQL;
  from: SQL;
  /** Conditions of its own: its workspace, who may see it, what is gone. */
  where: SQL[];
  columns: ScopeColumns;
  id: SQL;
};

/**
 * One kind's part of the union, cut to the page itself (by rank, then
 * newest) so no kind hands on more rows than could be shown; null when the
 * filters leave this kind out.
 */
function branch(context: BranchContext, parts: BranchParts): SQL | null {
  const scoped = scopeConditions(context.scope, parts.columns);
  if (scoped === null) return null;
  const conditions = [...parts.where, matches(context, parts.vector), ...scoped];
  const text = (value: SQL | undefined) => (value ? sql`${value}::text` : sql`null::text`);
  return sql`(
    select ${parts.kind}::text as kind,
           ${parts.id}::text as id,
           ${parts.title} as title,
           ${parts.source} as source,
           ${ranked(context, parts.vector, parts.weight)} as rank,
           ${parts.columns.created} as created_at,
           ${text(parts.issueId)} as issue_id,
           ${text(parts.projectId)} as project_id,
           ${text(parts.channelId)} as channel_id,
           ${text(parts.threadId)} as thread_id
      from ${parts.from}, q
     where ${sql.join(conditions, sql` and `)}
     order by rank desc, created_at desc
     limit ${context.limit}
  )`;
}

/**
 * Every kind's branch, for the kinds asked for. Talk about a thing (a
 * comment, chat, a thread, a reply, a meeting) ranks below the thing (an
 * issue, a document), as a weaker answer to the same words.
 */
function branches(context: BranchContext, type: SearchKind | undefined): SQL[] {
  const { workspaceId, viewerId } = context;
  const wanted = (kind: SearchKind) =>
    !type || type === kind || (type === 'thread' && kind === 'reply');
  const all: [SearchKind, () => SQL | null][] = [
    [
      'issue',
      () =>
        branch(context, {
          kind: 'issue',
          id: sql`i.id`,
          title: sql`i.title`,
          source: sql`coalesce(nullif(i.description, ''), i.title)`,
          vector: sql`i.search_vector`,
          weight: 1,
          issueId: sql`i.id`,
          projectId: sql`i.project_id`,
          from: sql`issues i`,
          where: [
            sql`i.workspace_id = ${workspaceId}`,
            boardVisibleTo(viewerId, sql`i.project_id`),
          ],
          columns: {
            author: sql`i.created_by`,
            created: sql`i.created_at`,
            project: sql`i.project_id`,
            assignee: sql`i.assignee_id`,
            status: sql`i.status`,
          },
        }),
    ],
    [
      'document',
      () =>
        branch(context, {
          kind: 'document',
          id: sql`d.id`,
          title: sql`d.title`,
          source: sql`coalesce(nullif(d.search_text, ''), d.title)`,
          vector: sql`d.search_vector`,
          weight: 1,
          projectId: sql`d.project_id`,
          from: sql`documents d`,
          where: [
            sql`d.workspace_id = ${workspaceId}`,
            sql`(d.draft = false or d.created_by = ${viewerId})`,
            boardVisibleTo(viewerId, sql`d.project_id`),
          ],
          columns: { author: sql`d.created_by`, created: sql`d.created_at` },
        }),
    ],
    [
      'comment',
      () =>
        branch(context, {
          kind: 'comment',
          id: sql`c.id`,
          title: sql`i2.title`,
          source: sql`c.body`,
          vector: sql`c.search_vector`,
          weight: 0.6,
          issueId: sql`c.issue_id`,
          projectId: sql`i2.project_id`,
          from: sql`comments c join issues i2 on i2.id = c.issue_id and i2.workspace_id = ${workspaceId}`,
          where: [
            sql`c.workspace_id = ${workspaceId}`,
            boardVisibleTo(viewerId, sql`i2.project_id`),
          ],
          columns: {
            author: sql`c.author_id`,
            created: sql`c.created_at`,
            project: sql`i2.project_id`,
          },
        }),
    ],
    [
      'message',
      () =>
        branch(context, {
          kind: 'message',
          id: sql`m.id`,
          title: sql`'#' || ch.name`,
          source: sql`m.body`,
          vector: sql`m.search_vector`,
          weight: 0.5,
          channelId: sql`m.channel_id`,
          from: sql`messages m join channels ch on ch.id = m.channel_id and ch.workspace_id = ${workspaceId}`,
          where: [sql`m.workspace_id = ${workspaceId}`],
          columns: {
            author: sql`m.author_id`,
            created: sql`m.created_at`,
            channel: sql`m.channel_id`,
          },
        }),
    ],
    [
      'thread',
      () =>
        branch(context, {
          kind: 'thread',
          id: sql`t.id`,
          title: sql`t.title`,
          source: sourceOf(context, sql`t.body`, sql`t.title`),
          vector: sql`t.search_vector`,
          weight: 0.8,
          threadId: sql`t.id`,
          from: sql`space_threads t`,
          where: [sql`t.workspace_id = ${workspaceId}`],
          columns: { author: sql`t.author_id`, created: sql`t.created_at` },
        }),
    ],
    [
      // Replies answer to Spaces with their threads; one taken down has an
      // empty body, so it never matches, and is never listed by a filter.
      'reply',
      () =>
        branch(context, {
          kind: 'reply',
          id: sql`r.id`,
          title: sql`t2.title`,
          source: sql`r.body`,
          vector: sql`r.search_vector`,
          weight: 0.6,
          threadId: sql`r.thread_id`,
          from: sql`space_replies r join space_threads t2 on t2.id = r.thread_id and t2.workspace_id = ${workspaceId}`,
          where: [sql`r.workspace_id = ${workspaceId}`, sql`r.deleted_at is null`],
          columns: { author: sql`r.author_id`, created: sql`r.created_at` },
        }),
    ],
    [
      // A meeting called off is not an answer to anything.
      'meeting',
      () =>
        branch(context, {
          kind: 'meeting',
          id: sql`mt.id`,
          title: sql`mt.title`,
          source: sourceOf(context, sql`mt.agenda`, sql`mt.title`),
          vector: sql`mt.search_vector`,
          weight: 0.7,
          from: sql`meetings mt`,
          where: [sql`mt.workspace_id = ${workspaceId}`, sql`mt.canceled_at is null`],
          columns: { author: sql`mt.organizer_id`, created: sql`mt.created_at` },
        }),
    ],
  ];
  return all
    .filter(([kind]) => wanted(kind))
    .map(([, build]) => build())
    .filter((part): part is SQL => part !== null);
}

/**
 * Turn user input into a tsquery, and search with it within the scope the
 * typed filters give (`search-scope.ts`).
 *
 * `websearch_to_tsquery` is the right parser for a search box: it accepts
 * quoted phrases, `or`, and leading `-` for exclusion, and -- unlike
 * `to_tsquery` -- it never throws on punctuation a user happens to type.
 * The word still being typed is added as a prefix (`typedPrefix`); it is
 * letters and digits only, so `to_tsquery` cannot throw on it either.
 *
 * With filters and no words, everything in the scope is listed, newest
 * first. Every condition is a parameter; the scope only ever narrows what
 * the workspace and the viewer's own reach already allow.
 */
export async function searchWorkspace(
  db: Executor,
  workspaceId: string,
  /**
   * Who is searching: their own drafts are found, nobody else's, and nothing
   * on a private board they are not on (board-access.ts).
   */
  viewerId: string,
  query: string,
  { limit = 20, type, scope = {} }: { limit?: number; type?: SearchKind; scope?: SearchScope } = {},
): Promise<SearchHit[]> {
  // Postgres refuses a NUL in text; nobody means one.
  const typed = query.replaceAll('\u0000', '');
  const trimmed = typed.trim();
  const words = trimmed.length > 0;
  if (!words && !scopeNarrows(scope)) return [];
  const { head, prefix } = typedPrefix(typed);

  const parts = branches({ workspaceId, viewerId, words, scope, limit }, type);
  if (parts.length === 0) return [];

  const tsquery = words
    ? sql`(case
             when ${prefix}::text is null then websearch_to_tsquery('english', ${trimmed})
             when ${head}::text = '' then to_tsquery('english', ${prefix}::text || ':*')
             else websearch_to_tsquery('english', ${head}::text)
                  && to_tsquery('english', ${prefix}::text || ':*')
           end)`
    : sql`null::tsquery`;
  // The excerpt, the costly part, is made only for the rows on the page.
  const snippet = words
    ? sql`ts_headline('english', translate(h.source, q.marks, ''), q.query, q.options)`
    : sql`left(regexp_replace(translate(h.source, q.marks, ''), '[[:space:]]+', ' ', 'g'), ${EXCERPT_CHARS})`;

  /*
   * One UNION rather than a round trip per kind, so ranking is comparable
   * across kinds and the limit applies to the merged set.
   */
  const rows = await db.execute<{
    kind: SearchHit['kind'];
    id: string;
    title: string;
    snippet: string;
    /** A message's or a comment's whole words, to excerpt without their marks. */
    source: string | null;
    rank: number;
    issue_id: string | null;
    project_id: string | null;
    channel_id: string | null;
    thread_id: string | null;
  }>(sql`
    with q as (select ${tsquery} as query,
                      ${HEADLINE_OPTIONS}::text as options,
                      ${START + STOP}::text as marks),
    hits as (
      select * from (${sql.join(parts, sql` union all `)}) found
       order by rank desc, created_at desc
       limit ${limit}
    )
    select h.kind, h.id, h.title, ${snippet} as snippet,
           case when h.kind in ('message', 'comment') then translate(h.source, q.marks, '') end
             as source,
           h.rank, h.issue_id, h.project_id, h.channel_id, h.thread_id
      from hits h, q
     order by h.rank desc, h.created_at desc
  `);

  return [...rows].map((row) => ({
    kind: row.kind,
    id: row.id,
    title: row.title,
    // Formatted words lose their marks before the matches are marked again, never after.
    parts:
      FORMATTED.has(row.kind) && row.source !== null
        ? plainExcerpt(row.source, headlineParts(row.snippet))
        : headlineParts(row.snippet),
    rank: Number(row.rank),
    issueId: row.issue_id,
    projectId: row.project_id,
    channelId: row.channel_id,
    threadId: row.thread_id,
  }));
}
