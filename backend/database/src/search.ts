import { sql } from 'drizzle-orm';
import { boardVisibleTo } from './board-access.ts';
import type { Executor } from './index.ts';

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

/**
 * Turn user input into a tsquery.
 *
 * `websearch_to_tsquery` is the right parser for a search box: it accepts
 * quoted phrases, `or`, and leading `-` for exclusion, and -- unlike
 * `to_tsquery` -- it never throws on punctuation a user happens to type.
 * The word still being typed is added as a prefix (`typedPrefix`); it is
 * letters and digits only, so `to_tsquery` cannot throw on it either.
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
  { limit = 20, type }: { limit?: number; type?: SearchKind } = {},
): Promise<SearchHit[]> {
  // Postgres refuses a NUL in text; nobody means one.
  const typed = query.replaceAll('\u0000', '');
  const trimmed = typed.trim();
  if (trimmed.length === 0) return [];
  const { head, prefix } = typedPrefix(typed);

  /*
   * One UNION rather than three round trips, so ranking is comparable across
   * kinds and the limit applies to the merged set. Each branch carries the
   * text its excerpt is made from; `ts_headline` then runs only on the page
   * of hits, from the same query.
   */
  const rows = await db.execute<{
    kind: SearchHit['kind'];
    id: string;
    title: string;
    snippet: string;
    rank: number;
    issue_id: string | null;
    project_id: string | null;
    channel_id: string | null;
    thread_id: string | null;
  }>(sql`
    with q as (select (case
                         when ${prefix}::text is null then websearch_to_tsquery('english', ${trimmed})
                         when ${head}::text = '' then to_tsquery('english', ${prefix}::text || ':*')
                         else websearch_to_tsquery('english', ${head}::text)
                              && to_tsquery('english', ${prefix}::text || ':*')
                       end) as query,
                      ${HEADLINE_OPTIONS}::text as options,
                      ${START + STOP}::text as marks,
                      ${type ?? null}::text as only),

    -- Ranked and cut to the page first; the excerpt, the costly part, is
    -- made below for the rows that survive, not for every match.
    hits as (
    select 'issue' as kind,
           i.id::text as id,
           i.title as title,
           coalesce(i.description, i.title) as source,
           ts_rank(i.search_vector, q.query) as rank,
           i.id::text as issue_id,
           i.project_id::text as project_id,
           null::text as channel_id,
           null::text as thread_id
      from issues i, q
     where i.workspace_id = ${workspaceId} and i.search_vector @@ q.query
       and ${boardVisibleTo(viewerId, sql`i.project_id`)}
       and (q.only is null or q.only = 'issue')

    union all

    select 'document', d.id::text, d.title,
           coalesce(d.search_text, d.title),
           ts_rank(d.search_vector, q.query),
           null, d.project_id::text, null, null
      from documents d, q
     where d.workspace_id = ${workspaceId} and d.search_vector @@ q.query
       and (d.draft = false or d.created_by = ${viewerId})
       and ${boardVisibleTo(viewerId, sql`d.project_id`)}
       and (q.only is null or q.only = 'document')

    union all

    select 'comment', c.id::text, i2.title,
           c.body,
           -- Comments rank below the things they are attached to: a match in
           -- a thread is usually a weaker answer than a match in the issue.
           ts_rank(c.search_vector, q.query) * 0.6,
           c.issue_id::text, i2.project_id::text, null, null
      from comments c
      join issues i2 on i2.id = c.issue_id and i2.workspace_id = ${workspaceId}, q
     where c.workspace_id = ${workspaceId} and c.search_vector @@ q.query
       and ${boardVisibleTo(viewerId, sql`i2.project_id`)}
       and (q.only is null or q.only = 'comment')

    union all

    -- Chat, threads, replies and meetings rank below issues and documents
    -- for the same reason comments do: talk about a thing is a weaker
    -- answer than the thing.
    select 'message', m.id::text, '#' || ch.name,
           m.body,
           ts_rank(m.search_vector, q.query) * 0.5,
           null, null, m.channel_id::text, null
      from messages m
      join channels ch on ch.id = m.channel_id and ch.workspace_id = ${workspaceId}, q
     where m.workspace_id = ${workspaceId} and m.search_vector @@ q.query
       and (q.only is null or q.only = 'message')

    union all

    -- The excerpt is the body where it matches, else the title, so the
    -- words found are always the ones marked.
    select 'thread', t.id::text, t.title,
           case when to_tsvector('english', t.body) @@ q.query then t.body else t.title end,
           ts_rank(t.search_vector, q.query) * 0.8,
           null, null, null, t.id::text
      from space_threads t, q
     where t.workspace_id = ${workspaceId} and t.search_vector @@ q.query
       and (q.only is null or q.only = 'thread')

    union all

    -- Replies answer to Spaces with their threads; one taken down has an
    -- empty body, so it never matches.
    select 'reply', r.id::text, t2.title,
           r.body,
           ts_rank(r.search_vector, q.query) * 0.6,
           null, null, null, r.thread_id::text
      from space_replies r
      join space_threads t2 on t2.id = r.thread_id and t2.workspace_id = ${workspaceId}, q
     where r.workspace_id = ${workspaceId} and r.deleted_at is null
       and r.search_vector @@ q.query
       and (q.only is null or q.only in ('thread', 'reply'))

    union all

    -- A meeting called off is not an answer to anything.
    select 'meeting', mt.id::text, mt.title,
           case when to_tsvector('english', coalesce(mt.agenda, '')) @@ q.query
                then mt.agenda else mt.title end,
           ts_rank(mt.search_vector, q.query) * 0.7,
           null, null, null, null
      from meetings mt, q
     where mt.workspace_id = ${workspaceId} and mt.canceled_at is null
       and mt.search_vector @@ q.query
       and (q.only is null or q.only = 'meeting')

     order by rank desc
     limit ${limit}
    )

    select h.kind, h.id, h.title,
           ts_headline('english', translate(h.source, q.marks, ''), q.query, q.options) as snippet,
           h.rank, h.issue_id, h.project_id, h.channel_id, h.thread_id
      from hits h, q
     order by h.rank desc
  `);

  return [...rows].map((row) => ({
    kind: row.kind,
    id: row.id,
    title: row.title,
    parts: headlineParts(row.snippet),
    rank: Number(row.rank),
    issueId: row.issue_id,
    projectId: row.project_id,
    channelId: row.channel_id,
    threadId: row.thread_id,
  }));
}
