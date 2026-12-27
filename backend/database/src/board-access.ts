import { and, Column, eq, inArray, is, type SQL, type SQLWrapper, sql } from 'drizzle-orm';
import type { Executor } from './index.ts';
import { auditEvents, issues, notifications, projectMembers, projects } from './schema.ts';

/**
 * Private boards: who may read a board, in one place.
 *
 * A board is public unless `projects.private` is set; a private one is read
 * only by the people in `project_members`, whatever their role. An owner
 * or admin who is not on it sees its name in the Private boards list and
 * nothing more. An agent reads it only when the agent itself was added, so
 * a token acting for an agent reaches no further than the agent does.
 *
 * Every read that can show an issue, a count of issues, or that a board
 * exists goes through one of these: a predicate for a query, or a check
 * for a single board. They answer the same question the same way, so a
 * route cannot reveal what another hides.
 *
 * The predicates take the column holding a board id or an issue id. Inside
 * them only aliased tables are named (`pv_`, `pm_`, `iv_`), so a column the
 * caller passes bare (drizzle renders one-table selects without the table
 * name) still means the caller's: `project_id` and `issue_id` are columns
 * of none of the tables the first level of each subquery reads.
 */

/**
 * A column with its table's name before it, so a one-table select (which
 * drizzle writes bare) still names the caller's row inside a subquery.
 */
function qualified(ref: SQLWrapper | SQL): SQLWrapper | SQL {
  return is(ref, Column) ? sql`${ref.table}.${sql.identifier(ref.name)}` : ref;
}

/**
 * True for a row on a board `viewerId` may read: any public board, or a
 * private one they are on. A null board id is public (nothing to hide).
 */
export function boardVisibleTo(viewerId: string | SQL, projectId: SQLWrapper | SQL): SQL {
  return sql`not exists (
    select 1 from projects pv_
     where pv_.id = ${qualified(projectId)} and pv_.private
       and not exists (
         select 1 from project_members pm_
          where pm_.project_id = pv_.id and pm_.user_id = ${viewerId}
       )
  )`;
}

/**
 * True for a row about an issue `viewerId` may read: one on a board they
 * may read. A null issue id, or one that is gone, hides nothing.
 */
export function issueVisibleTo(viewerId: string | SQL, issueId: SQLWrapper | SQL): SQL {
  return sql`not exists (
    select 1 from issues iv_
      join projects pv_ on pv_.id = iv_.project_id
     where iv_.id = ${qualified(issueId)} and pv_.private
       and not exists (
         select 1 from project_members pm_
          where pm_.project_id = pv_.id and pm_.user_id = ${viewerId}
       )
  )`;
}

/**
 * For a query over `projects` itself: the boards `viewerId` may read. The
 * table is named in full, so it holds in a join or a one-table select.
 */
export function projectRowVisibleTo(viewerId: string): SQL {
  return sql`(${projects}.private = false or exists (
    select 1 from project_members pm_
     where pm_.project_id = ${projects}.id and pm_.user_id = ${viewerId}
  ))`;
}

/** The private boards of a workspace `viewerId` is not on: what to leave out in code. */
export async function hiddenBoardIds(
  db: Executor,
  workspaceId: string,
  viewerId: string,
): Promise<Set<string>> {
  const rows = await db
    .select({ id: projects.id })
    .from(projects)
    .where(
      and(
        eq(projects.workspaceId, workspaceId),
        eq(projects.private, true),
        sql`not exists (
          select 1 from project_members pm_
           where pm_.project_id = ${projects}.id and pm_.user_id = ${viewerId}
        )`,
      ),
    );
  return new Set(rows.map((row) => row.id));
}

/** Whether `viewerId` may read this board of this workspace; false for one that is not there. */
export async function mayReadBoard(
  db: Executor,
  workspaceId: string,
  projectId: string,
  viewerId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(
      and(
        eq(projects.id, projectId),
        eq(projects.workspaceId, workspaceId),
        projectRowVisibleTo(viewerId),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/** Whether `viewerId` may read this issue of this workspace; false for one that is not there. */
export async function mayReadIssue(
  db: Executor,
  workspaceId: string,
  issueId: string,
  viewerId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: issues.id })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(
      and(
        eq(issues.id, issueId),
        eq(issues.workspaceId, workspaceId),
        projectRowVisibleTo(viewerId),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/**
 * Who may read a board: null for a public one (the whole workspace), the
 * ids of its people for a private one. What notices, live events and chat
 * posts about it are kept to.
 */
export async function boardAudience(
  db: Executor,
  workspaceId: string,
  projectId: string,
): Promise<Set<string> | null> {
  const [board] = await db
    .select({ private: projects.private })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.workspaceId, workspaceId)))
    .limit(1);
  // Gone: nobody hears of it.
  if (!board) return new Set();
  if (!board.private) return null;
  const rows = await db
    .select({ userId: projectMembers.userId })
    .from(projectMembers)
    .where(
      and(eq(projectMembers.projectId, projectId), eq(projectMembers.workspaceId, workspaceId)),
    );
  return new Set(rows.map((row) => row.userId));
}

/** The board an issue is on, or null once it is gone. */
export async function boardOfIssue(
  db: Executor,
  workspaceId: string,
  issueId: string,
): Promise<string | null> {
  const [row] = await db
    .select({ projectId: issues.projectId })
    .from(issues)
    .where(and(eq(issues.id, issueId), eq(issues.workspaceId, workspaceId)))
    .limit(1);
  return row?.projectId ?? null;
}

/**
 * The board a notice or an audit entry is about, from what it names, as a
 * SQL expression over the row's `entity_type`, `entity_id` and `payload`
 * (text holding JSON): an issue, a comment, an attachment, a board, a cycle
 * or a milestone. An issue since deleted is found by the key its entry kept
 * (`ABC-12` is on board `ABC`). Null when it is about no board. Columns are
 * named with the table, so none can be read as a subquery's own.
 */
export function boardOfEntry(table: typeof auditEvents | typeof notifications): SQL {
  const workspaceId = sql`${table}.workspace_id`;
  const entityId = sql`${table}.entity_id`;
  const payload = sql`${table}.payload`;
  const key = sql`(case when left(ltrim(${payload}), 1) = '{' then (${payload})::jsonb ->> 'key' end)`;
  // A comment or an attachment since deleted: the issue its entry named.
  const named = sql`(case when left(ltrim(${payload}), 1) = '{' then (${payload})::jsonb ->> 'issueId' end)`;
  const namedIssue = sql`(select ie_.project_id from issues ie_
    where ${named} ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      and ie_.id = (case when ${named} ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                         then (${named})::uuid end))`;
  return sql`(case ${table}.entity_type
    when 'issue' then coalesce(
      (select ie_.project_id from issues ie_ where ie_.id = ${entityId}),
      (select te_.project_id from trashed_issues te_ where te_.issue_id = ${entityId}),
      (select pe_.id from projects pe_
        where pe_.workspace_id = ${workspaceId}
          and pe_.key = split_part(${key}, '-', 1))
    )
    when 'comment' then coalesce((
      select ie_.project_id from comments ce_ join issues ie_ on ie_.id = ce_.issue_id
       where ce_.id = ${entityId}), ${namedIssue})
    when 'attachment' then coalesce((
      select ie_.project_id from attachments ae_ join issues ie_ on ie_.id = ae_.issue_id
       where ae_.id = ${entityId}), ${namedIssue})
    when 'project' then ${entityId}
    when 'cycle' then (select ye_.project_id from cycles ye_ where ye_.id = ${entityId})
    when 'milestone' then (select me_.project_id from milestones me_ where me_.id = ${entityId})
    else null::uuid
  end)`;
}

/** A uuid as Postgres takes one, so a payload's text is never cast blindly. */
const UUID_TEXT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * True for a notice `viewerId` may still read: about no board, or about one
 * they may read, by what it is about (an issue, a comment on one, a board
 * or a cycle) and by the issue its payload names. Someone taken off a
 * private board stops seeing what they were told about it there. Reads
 * only issues, comments, cycles and boards, so the worker may use it too.
 */
export function noticeVisibleTo(
  /** Who reads it; the row's own `user_id` when each row has its own reader. */
  viewerId: string | SQL = sql`${notifications}.user_id`,
): SQL {
  const entityId = sql`${notifications}.entity_id`;
  const payload = sql`${notifications}.payload`;
  const field = sql`(case when left(ltrim(${payload}), 1) = '{'
    then (${payload})::jsonb ->> 'issueId' end)`;
  const issueId = sql`(case when ${field} ~* ${UUID_TEXT.source} then ${field}::uuid end)`;
  const board = sql`(case ${notifications}.entity_type
    when 'issue' then (select in_.project_id from issues in_ where in_.id = ${entityId})
    when 'comment' then (
      select in_.project_id from comments cn_ join issues in_ on in_.id = cn_.issue_id
       where cn_.id = ${entityId})
    when 'project' then ${entityId}
    when 'cycle' then (select yn_.project_id from cycles yn_ where yn_.id = ${entityId})
    else null::uuid
  end)`;
  return sql`(${boardVisibleTo(viewerId, board)} and ${issueVisibleTo(viewerId, issueId)})`;
}

/** Something a notice or a post can be about that sits on a board. */
export type BoardRef = { kind: 'issue' | 'comment' | 'project' | 'cycle'; id: string };

/** The key a `BoardRef` is found by in `privateBoardsOf`'s answer. */
export const boardRefKey = (ref: BoardRef) => `${ref.kind}:${ref.id.toLowerCase()}`;

/**
 * Of these refs, those on a private board, with who is on each such board:
 * two queries however many there are. A ref on a public board, on none, or
 * gone is left out. Reads issues, comments, cycles and boards only, which
 * the worker may read as the API does.
 */
export async function privateBoardsOf(
  db: Executor,
  refs: readonly BoardRef[],
): Promise<{ boardOf: Map<string, string>; people: Map<string, Set<string>> }> {
  const wanted = [
    ...new Map(
      refs.filter((ref) => UUID_TEXT.test(ref.id)).map((ref) => [boardRefKey(ref), ref]),
    ).values(),
  ];
  const boardOf = new Map<string, string>();
  const people = new Map<string, Set<string>>();
  if (wanted.length === 0) return { boardOf, people };
  const values = sql.join(
    wanted.map((ref) => sql`(${ref.kind}::text, ${ref.id}::uuid)`),
    sql`, `,
  );
  const rows = await db.execute<{ kind: string; id: string; project_id: string }>(sql`
    select r_.kind, r_.id::text as id, pr_.id::text as project_id
      from (values ${values}) as r_(kind, id)
      join projects pr_ on pr_.private and pr_.id = (case r_.kind
        when 'issue' then (select ir_.project_id from issues ir_ where ir_.id = r_.id)
        when 'comment' then (
          select ir_.project_id from comments cr_ join issues ir_ on ir_.id = cr_.issue_id
           where cr_.id = r_.id)
        when 'cycle' then (select yr_.project_id from cycles yr_ where yr_.id = r_.id)
        when 'project' then r_.id
      end)
  `);
  for (const row of rows) boardOf.set(`${row.kind}:${row.id}`, row.project_id);
  const boards = [...new Set(boardOf.values())];
  if (boards.length === 0) return { boardOf, people };
  const seats = await db
    .select({ projectId: projectMembers.projectId, userId: projectMembers.userId })
    .from(projectMembers)
    .where(inArray(projectMembers.projectId, boards));
  for (const board of boards) people.set(board, new Set());
  for (const seat of seats) people.get(seat.projectId)?.add(seat.userId);
  return { boardOf, people };
}

/**
 * The board an audit entry's payload names as `projectId`, when it does and
 * it reads as an id; null otherwise. For entries about something else that
 * name a board all the same (a board put under an initiative), alongside
 * `boardOfEntry`. Named with the table, as `boardOfEntry` is.
 */
export function boardNamedIn(table: typeof auditEvents): SQL {
  const payload = sql`${table}.payload`;
  const named = sql`(case when left(ltrim(${payload}), 1) = '{' then (${payload})::jsonb ->> 'projectId' end)`;
  return sql`(case when ${named} ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then (${named})::uuid end)`;
}

/**
 * True for an audit entry `viewerId` may read as far as boards go: not
 * about a private board they are not on, by what it is about or by a board
 * its payload names.
 */
export function auditEntryVisibleTo(viewerId: string): SQL {
  return sql`(${boardVisibleTo(viewerId, boardOfEntry(auditEvents))}
    and ${boardVisibleTo(viewerId, boardNamedIn(auditEvents))})`;
}
