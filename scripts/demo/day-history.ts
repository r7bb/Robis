/**
 * Development only: two weeks of history for demo:day. Everything a run
 * makes is made now, through the API; this last step moves what the burst
 * of activity made back over the past fourteen days, weekdays busier than
 * weekends, so the home's activity river and the Feed have a shape.
 *
 * It writes straight to the local stack's own database container, as its
 * owner, the one thing in demo:day that does not go through the API. It
 * touches only rows made or changed inside the burst's window, in the
 * workspaces it is given, and never the audit trail, documents or stories.
 */

import { dayWeights, pastMoment } from './day-dates.ts';
import type { Random } from './plan.ts';

/** The local compose stack's database: never the public stack's. */
const PG_CONTAINER = 'robis-postgres-1';
const PG_ARGS = ['psql', '-U', 'robis', '-d', 'robis', '-v', 'ON_ERROR_STOP=1', '-At', '-F', '|'];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HOUR_MS = 3_600_000;
/** An issue changed later than it was filed is changed within this long of it. */
const MAX_CHANGE_GAP_HOURS = 30;
/** A notification older than this many days reads as read. */
const READ_AFTER_DAYS = 2;

/** Run SQL in the local stack's database; its output, rows as `a|b`. */
export async function runSql(sql: string): Promise<string> {
  const child = Bun.spawn(['docker', 'exec', '-i', PG_CONTAINER, ...PG_ARGS], {
    stdin: new TextEncoder().encode(sql),
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [out, err, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (code !== 0) throw new Error(`psql in ${PG_CONTAINER} failed (${code}): ${err.trim()}`);
  return out;
}

/** The database's own clock, which the rows are stamped by. */
export async function databaseNow(): Promise<string> {
  return (await runSql('SELECT now();')).trim();
}

/** A list of ids as a SQL array, each checked to be one first. */
export const ids = (list: readonly string[]) => {
  for (const id of list) if (!UUID.test(id)) throw new Error(`not an id: ${id}`);
  return `ARRAY[${list.map((id) => `'${id}'`).join(',')}]::uuid[]`;
};

/** Rows of `table` made in the window, as `table|id`. */
const madeIn = (table: string, scope: string, from: string, to: string) =>
  `SELECT '${table}', id::text FROM ${table} WHERE workspace_id = ANY(${scope})
     AND created_at BETWEEN '${from}' AND '${to}'`;

const TABLES = [
  'comments',
  'posts',
  'post_comments',
  'messages',
  'space_threads',
  'space_replies',
  'project_updates',
  'notifications',
] as const;
type Table = (typeof TABLES)[number];
/** Rows that count on the home's activity river, besides the issues themselves. */
const BOARD_TABLES: ReadonlySet<Table> = new Set(['comments', 'project_updates']);
/** How much of each kind stays on today. */
const BOARD_TODAY_SHARE = 0.08;
const TALK_TODAY_SHARE = 0.4;

/** What the window made or changed: every row's table and id, and each issue's part in it. */
async function windowRows(workspaceIds: readonly string[], from: string, to: string) {
  const scope = ids(workspaceIds);
  const issues = `SELECT 'issue', id || ',' || (created_at >= '${from}')::text
    || ',' || (updated_at > created_at + interval '1 second')::text
    FROM issues WHERE workspace_id = ANY(${scope}) AND updated_at BETWEEN '${from}' AND '${to}'`;
  const sql = [issues, ...TABLES.map((table) => madeIn(table, scope, from, to))].join(
    '\nUNION ALL\n',
  );
  const out = await runSql(`${sql};`);
  return out
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [table, rest] = line.split('|') as [string, string];
      return { table, rest };
    });
}

type IssueMove = { id: string; created: Date | null; changed: Date; leadHours: number };

/** When an issue the window made or changed now reads as made and changed; null keeps it today. */
function issueMove(rest: string, when: () => Date | null, random: Random): IssueMove | null {
  const [id, madeNow, changedSince] = rest.split(',');
  const at = when();
  if (!at || !id) return null;
  const leadHours = 24 + Math.floor(random() * 72);
  if (madeNow !== 'true') return { id, created: null, changed: at, leadHours };
  const gap = changedSince === 'true' ? random() * MAX_CHANGE_GAP_HOURS * HOUR_MS : 0;
  const changed = new Date(Math.min(at.getTime() + gap, Date.now() - HOUR_MS));
  return { id, created: at, changed, leadHours };
}

const stamp = (at: Date | null) =>
  at ? `'${at.toISOString()}'::timestamptz` : 'NULL::timestamptz';

function issueSql(moves: readonly IssueMove[], from: string): string {
  if (moves.length === 0) return '';
  const values = moves
    .map((m) => `('${m.id}'::uuid, ${stamp(m.created)}, ${stamp(m.changed)}, ${m.leadHours})`)
    .join(',\n');
  // An issue filed before the window but changed in it: filed a day or few before the change.
  return `UPDATE issues i SET
      created_at = COALESCE(v.c, LEAST(i.created_at, v.u - make_interval(hours => v.lead))),
      updated_at = v.u,
      completed_at = CASE WHEN i.completed_at >= '${from}' THEN v.u ELSE i.completed_at END
    FROM (VALUES ${values}) AS v(id, c, u, lead) WHERE i.id = v.id;\n`;
}

/** How each table's moved rows are written, kept after what they belong to. */
const AFTER: Readonly<Record<Table, (at: string) => string>> = {
  comments: (at) =>
    `UPDATE comments t SET created_at = ${at}, updated_at = ${at} FROM (VALUES %) AS v(id, at), issues p
       WHERE t.id = v.id AND p.id = t.issue_id;`,
  posts: () =>
    'UPDATE posts t SET created_at = v.at FROM (VALUES %) AS v(id, at) WHERE t.id = v.id;',
  post_comments: (at) =>
    `UPDATE post_comments t SET created_at = ${at} FROM (VALUES %) AS v(id, at), posts p
       WHERE t.id = v.id AND p.id = t.post_id;`,
  messages: () =>
    'UPDATE messages t SET created_at = v.at FROM (VALUES %) AS v(id, at) WHERE t.id = v.id;',
  space_threads: () =>
    `UPDATE space_threads t SET created_at = v.at, last_activity_at = v.at,
       solved_at = CASE WHEN t.solved_at IS NULL THEN NULL ELSE v.at END
       FROM (VALUES %) AS v(id, at) WHERE t.id = v.id;`,
  space_replies: (at) =>
    `UPDATE space_replies t SET created_at = ${at} FROM (VALUES %) AS v(id, at), space_threads p
       WHERE t.id = v.id AND p.id = t.thread_id;`,
  project_updates: () =>
    'UPDATE project_updates t SET created_at = v.at FROM (VALUES %) AS v(id, at) WHERE t.id = v.id;',
  notifications: () =>
    `UPDATE notifications t SET created_at = v.at,
       read_at = CASE WHEN t.read_at IS NULL AND v.at < now() - interval '${READ_AFTER_DAYS} days'
                      THEN v.at + interval '2 hours' ELSE t.read_at END
       FROM (VALUES %) AS v(id, at) WHERE t.id = v.id;`,
};

/** After what it belongs to, and never in the future. */
const AFTER_PARENT = "LEAST(now(), GREATEST(v.at, p.created_at + interval '10 minutes'))";

function tableSql(table: Table, moved: readonly { id: string; at: Date }[]): string {
  if (moved.length === 0) return '';
  const values = moved.map((row) => `('${row.id}'::uuid, ${stamp(row.at)})`).join(',\n');
  return `${AFTER[table](AFTER_PARENT).replace('%', values)}\n`;
}

/** Threads take the time of their latest reply, once the replies have moved. */
const THREADS_CATCH_UP = `UPDATE space_threads t SET last_activity_at = GREATEST(t.created_at,
    (SELECT max(r.created_at) FROM space_replies r WHERE r.thread_id = t.id AND r.deleted_at IS NULL))
  WHERE t.workspace_id = ANY(%);\n`;

/**
 * Work planned into a cycle in the window was planned on its first morning,
 * unless it was filed later, so the cycle does not read as all added mid-way.
 */
const PLANNED_AT_START = (scope: string, from: string, to: string) =>
  `UPDATE issues i SET cycle_added_at = GREATEST(i.created_at,
      (c.starts_on::timestamp + interval '9 hours') AT TIME ZONE c.time_zone)
    FROM cycles c WHERE c.id = i.cycle_id AND i.workspace_id = ANY(${scope})
      AND i.cycle_added_at BETWEEN '${from}' AND '${to}';\n`;

export type Spread = Record<string, number>;

/**
 * Move what was made between `from` and `to` (database times) in these
 * workspaces back over the past two weeks. Says how many rows of each kind
 * moved; those that landed on today stay as they were.
 */
export async function spreadHistory(
  workspaceIds: readonly string[],
  from: string,
  to: string,
  random: Random,
): Promise<Spread> {
  if (workspaceIds.length === 0) return {};
  const now = new Date();
  // Work on the boards is spread wide; talk stays mostly on today, as a busy day has it.
  const boardWeights = dayWeights(now, random, BOARD_TODAY_SHARE);
  const talkWeights = dayWeights(now, random, TALK_TODAY_SHARE);
  const when = () => pastMoment(boardWeights, now, random);
  const whenSaid = (table: Table) => () =>
    pastMoment(BOARD_TABLES.has(table) ? boardWeights : talkWeights, now, random);
  const rows = await windowRows(workspaceIds, from, to);
  const moves = rows
    .filter((row) => row.table === 'issue')
    .flatMap((row) => issueMove(row.rest, when, random) ?? []);
  const byTable = TABLES.map((table) => ({
    table,
    moved: rows
      .filter((row) => row.table === table && UUID.test(row.rest))
      .flatMap((row) => {
        const at = whenSaid(table)();
        return at ? [{ id: row.rest, at }] : [];
      }),
  }));
  const sql = [
    'BEGIN;\n',
    issueSql(moves, from),
    ...byTable.map(({ table, moved }) => tableSql(table, moved)),
    THREADS_CATCH_UP.replace('%', ids(workspaceIds)),
    PLANNED_AT_START(ids(workspaceIds), from, to),
    'COMMIT;\n',
  ].join('');
  await runSql(sql);
  return Object.fromEntries([
    ['issues', moves.length],
    ...byTable.map(({ table, moved }) => [table, moved.length]),
  ]);
}
