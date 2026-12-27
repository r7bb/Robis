import { and, Column, eq, inArray, is, type SQL, type SQLWrapper, sql } from 'drizzle-orm';
import type { Executor } from './index.ts';
import {
  auditEvents,
  decisions,
  deletedPrivateBoards,
  issues,
  notifications,
  projectMembers,
  projects,
  trashedIssues,
} from './schema.ts';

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
 * The board of an entry that is about a board's things but whose board can
 * no longer be found, in a workspace that has or had a private board. It
 * could have been the private one, so nobody reads it: fail closed.
 */
export const UNKNOWN_BOARD = '00000000-0000-0000-0000-000000000000';

/**
 * True for a row on a board `viewerId` may read: any public board, or a
 * private one they are on. A private board since deleted is read only by
 * those on it when it went (`deleted_private_boards`), and an unknown board
 * (`UNKNOWN_BOARD`) by nobody. A null board id is public (nothing to hide).
 */
export function boardVisibleTo(viewerId: string | SQL, projectId: SQLWrapper | SQL): SQL {
  // The board is worked out once per row: `offset 0` keeps the planner from
  // copying the expression (often a long one) into each test below.
  return sql`not exists (
    select 1 from (select (${qualified(projectId)})::uuid as id offset 0) bv_
     where bv_.id = ${UNKNOWN_BOARD}::uuid
        or exists (
          select 1 from projects pv_
           where pv_.id = bv_.id and pv_.private
             and not exists (
               select 1 from project_members pm_
                where pm_.project_id = pv_.id and pm_.user_id = ${viewerId}))
        or exists (
          select 1 from deleted_private_boards dv_
           where dv_.project_id = bv_.id and not (${viewerId}::uuid = any(dv_.member_ids)))
  )`;
}

/**
 * True when a workspace has, or had, a private board. Where it has none,
 * nothing in it is hidden, so the checks after this can be skipped. Given a
 * workspace id (not a column), it is worked out once per statement.
 */
function workspaceHasPrivate(workspaceId: string | SQL): SQL {
  return sql`(exists (
      select 1 from projects pw_ where pw_.workspace_id = ${workspaceId} and pw_.private)
    or exists (
      select 1 from deleted_private_boards dw_ where dw_.workspace_id = ${workspaceId}))`;
}

/** The board a decision is on, or was on when that private board was deleted. */
function decisionBoard(alias: string): SQL {
  const at = sql.raw(alias);
  return sql`coalesce(${at}.project_id, ${at}.former_board_id)`;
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

/**
 * The private boards of a workspace `viewerId` is not on, and those since
 * deleted that they were not on when they went: what to leave out in code.
 * Also `UNKNOWN_BOARD`, so a row given it in code is left out too.
 */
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
  const gone = await db
    .select({ id: deletedPrivateBoards.projectId })
    .from(deletedPrivateBoards)
    .where(
      and(
        eq(deletedPrivateBoards.workspaceId, workspaceId),
        sql`not (${viewerId}::uuid = any(${deletedPrivateBoards.memberIds}))`,
      ),
    );
  return new Set([...rows, ...gone].map((row) => row.id).concat(UNKNOWN_BOARD));
}

/**
 * The board a deleted issue was on, from what the Trash kept: its board
 * column while the board stands, else the board id its copy recorded (the
 * column empties when the board is deleted).
 */
export function trashedBoard(): SQL {
  const kept = sql`(${trashedIssues}.snapshot -> 'issue' ->> 'project_id')`;
  return sql`coalesce(${trashedIssues}.project_id,
    (case when ${kept} ~* ${UUID_PATTERN} then (${kept})::uuid end))`;
}

/**
 * When a private board is deleted: keep who was on it, so what it leaves
 * behind stays theirs. Call in the delete's transaction, before the delete
 * (its seats go with it).
 */
export async function rememberPrivateBoard(
  tx: Executor,
  board: { id: string; workspaceId: string; key: string; private: boolean; createdAt: Date },
): Promise<void> {
  if (!board.private) return;
  // Its decisions outlive it (their board link empties): they keep its id.
  await tx
    .update(decisions)
    .set({ formerBoardId: board.id })
    .where(and(eq(decisions.workspaceId, board.workspaceId), eq(decisions.projectId, board.id)));
  const seats = await tx
    .select({ userId: projectMembers.userId })
    .from(projectMembers)
    .where(eq(projectMembers.projectId, board.id));
  await tx
    .insert(deletedPrivateBoards)
    .values({
      projectId: board.id,
      workspaceId: board.workspaceId,
      key: board.key,
      memberIds: seats.map((seat) => seat.userId),
      boardCreatedAt: board.createdAt,
    })
    .onConflictDoNothing();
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

/** A uuid as text, for a pattern in SQL (case does not matter). */
const UUID_PATTERN = '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

/** The fields an entry's payload may name its board's things by. */
type PayloadField = 'key' | 'issueId' | 'documentId' | 'projectId';

/**
 * One field of a row's payload (text holding JSON) as text, or null. A
 * payload that is not JSON (an old or damaged row) reads as having none,
 * rather than failing the whole query.
 */
function payloadField(payload: SQL, field: PayloadField): SQL {
  return sql`(${parsedPayload(payload)} ->> ${sql.raw(`'${field}'`)})`;
}

/** A row's payload as JSON, or null when it is not JSON: never a failed cast. */
function parsedPayload(payload: SQL): SQL {
  const text = sql`(${payload})::text`;
  return sql`(case when pg_input_is_valid(${text}, 'jsonb') then (${text})::jsonb end)`;
}

/** One field of a payload already parsed (`parsedPayload`), as text. */
function fieldOf(parsed: SQL, field: PayloadField): SQL {
  return sql`(${parsed} ->> ${sql.raw(`'${field}'`)})`;
}

/** Text as a uuid when it reads as one, else null: never a failed cast. */
function asUuid(text: SQL): SQL {
  return sql`(case when ${text} ~* ${UUID_PATTERN} then (${text})::uuid end)`;
}

/**
 * The board an issue is or was on: the issue itself, else the Trash, which
 * keeps the board id in its copy even after the board is deleted.
 */
function boardOfIssueId(issueId: SQL): SQL {
  const kept = sql`(te_.snapshot -> 'issue' ->> 'project_id')`;
  return sql`coalesce(
    (select ie_.project_id from issues ie_ where ie_.id = ${issueId}),
    (select coalesce(te_.project_id, ${asUuid(kept)})
       from trashed_issues te_ where te_.issue_id = ${issueId}))`;
}

/**
 * The board of an issue known only by its key (`HUSH-3`): a private board
 * deleted since that had the key when the entry was written, else the board
 * with that key now.
 */
function boardOfKey(workspaceId: SQL, key: SQL, at: SQL): SQL {
  const prefix = sql`split_part(${key}, '-', 1)`;
  return sql`coalesce(
    (select dk_.project_id from deleted_private_boards dk_
      where dk_.workspace_id = ${workspaceId} and dk_.key = ${prefix}
        and ${at} between dk_.board_created_at and dk_.deleted_at
      order by dk_.deleted_at desc limit 1),
    (select pk_.id from projects pk_ where pk_.workspace_id = ${workspaceId} and pk_.key = ${prefix}))`;
}

/**
 * For something on a board that cannot be found: `UNKNOWN_BOARD` (nobody
 * reads it) when the workspace has or had a private board, else null.
 */
function unknownIn(workspaceId: SQL): SQL {
  return sql`(case when ${workspaceHasPrivate(workspaceId)} then ${UNKNOWN_BOARD}::uuid end)`;
}

/**
 * The board one thing is on, by its kind and id, for what keeps no payload
 * (a webhook's delivery): a board, an issue (or the board the Trash says it
 * was on), a comment on one, or a document. Something on a board that is
 * gone is `UNKNOWN_BOARD` where a private board is or was; null when it is
 * about no board. Reads the Trash's board column only, never its copy.
 */
export function boardOfSubject(workspaceId: string, entityType: string, entityId: string): SQL {
  const ws = sql`${workspaceId}::uuid`;
  const id = sql`${entityId}::uuid`;
  const unknown = unknownIn(ws);
  return sql`(case ${entityType}::text
    when 'project' then ${id}
    when 'issue' then coalesce(
      (select is_.project_id from issues is_ where is_.id = ${id}),
      (select ts_.project_id from trashed_issues ts_ where ts_.issue_id = ${id}),
      ${unknown})
    when 'comment' then coalesce((
      select is_.project_id from comments cs_ join issues is_ on is_.id = cs_.issue_id
       where cs_.id = ${id}), ${unknown})
    when 'document' then (case
      when exists (select 1 from documents ds_ where ds_.id = ${id})
      then (select ds_.project_id from documents ds_ where ds_.id = ${id})
      else ${unknown} end)
    when 'decision' then (case
      when exists (select 1 from decisions xs_ where xs_.id = ${id})
      then (select ${decisionBoard('xs_')} from decisions xs_ where xs_.id = ${id})
      else ${unknown} end)
    else null::uuid
  end)`;
}

/**
 * The board a notice or an audit entry is about, from what it names, as a
 * SQL expression over the row's `entity_type`, `entity_id`, `payload` (text
 * holding JSON) and `created_at`: an issue, a comment, an attachment, a
 * board, a cycle, a milestone, a document or a comment on one, a saved
 * view, a decision, or anything whose payload names an issue. An issue
 * since deleted is found in the Trash, or by the key its entry kept
 * (`ABC-12` is on board `ABC`). Something on a board that cannot be found
 * any more is `UNKNOWN_BOARD` in a workspace that has or had a private
 * board, so it is hidden rather than shown to all. Null when it is about
 * no board (a workspace document, a label, a channel...). Columns are named
 * with the table, so none can be read as a subquery's own.
 */
export function boardOfEntry(table: typeof auditEvents | typeof notifications): SQL {
  const workspaceId = sql`${table}.workspace_id`;
  const entityId = sql`${table}.entity_id`;
  const at = sql`${table}.created_at`;
  // The payload is parsed once per row, in the subquery below (`pe_.j`).
  const parsed = sql`pe_.j`;
  const key = fieldOf(parsed, 'key');
  const namedIssue = asUuid(fieldOf(parsed, 'issueId'));
  const namedBoard = asUuid(fieldOf(parsed, 'projectId'));
  const namedDocument = asUuid(fieldOf(parsed, 'documentId'));
  const unknown = unknownIn(workspaceId);
  const byKey = boardOfKey(workspaceId, key, at);
  // What an issue's things fall back on once they are gone.
  const gone = sql`coalesce(${boardOfIssueId(namedIssue)}, ${byKey}, ${unknown})`;
  // A thing that is gone: the board its entry was written with (null for a
  // workspace-level thing, written so since private boards); only an older
  // entry that names no board at all is unknown.
  const said = sql`(case when (${parsed} -> 'projectId') is not null
    then ${namedBoard} else ${unknown} end)`;
  const ofDocument = (documentId: SQL) =>
    sql`(select de_.project_id from documents de_ where de_.id = ${documentId})`;
  const documentThere = (documentId: SQL) =>
    sql`exists (select 1 from documents de_ where de_.id = ${documentId})`;
  return sql`(select (case ${table}.entity_type
    when 'issue' then coalesce(${boardOfIssueId(entityId)}, ${namedBoard}, ${byKey}, ${unknown})
    when 'comment' then coalesce((
      select ie_.project_id from comments ce_ join issues ie_ on ie_.id = ce_.issue_id
       where ce_.id = ${entityId}), ${gone})
    when 'attachment' then coalesce((
      select ie_.project_id from attachments ae_ join issues ie_ on ie_.id = ae_.issue_id
       where ae_.id = ${entityId}), ${gone})
    when 'proposal' then coalesce((
      select ie_.project_id from workflow_proposals po_ join issues ie_ on ie_.id = po_.issue_id
       where po_.id = ${entityId}), ${gone})
    when 'project' then ${entityId}
    when 'cycle' then coalesce(
      (select ye_.project_id from cycles ye_ where ye_.id = ${entityId}), ${namedBoard}, ${unknown})
    when 'milestone' then coalesce(
      (select me_.project_id from milestones me_ where me_.id = ${entityId}), ${namedBoard}, ${unknown})
    when 'document' then (case when ${documentThere(entityId)} then ${ofDocument(entityId)}
      else ${said} end)
    when 'document_comment' then (case
      when exists (select 1 from document_comments dc_ where dc_.id = ${entityId}) then (
        select de_.project_id from document_comments dc_ join documents de_ on de_.id = dc_.document_id
         where dc_.id = ${entityId})
      when ${documentThere(namedDocument)} then ${ofDocument(namedDocument)}
      else ${said} end)
    when 'saved_view' then (case
      when exists (select 1 from saved_views ve_ where ve_.id = ${entityId}) then (
        select ve_.project_id from saved_views ve_ where ve_.id = ${entityId})
      else ${said} end)
    when 'decision' then (case
      when exists (select 1 from decisions xe_ where xe_.id = ${entityId}) then (
        select ${decisionBoard('xe_')} from decisions xe_ where xe_.id = ${entityId})
      else ${said} end)
    else (case when ${namedIssue} is not null then ${gone} end)
  end) from (select ${parsedPayload(sql`${table}.payload`)} as j offset 0) pe_)`;
}

/** A uuid as Postgres takes one, so a payload's text is never cast blindly. */
const UUID_TEXT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * True for a notice `viewerId` may still read: about no board, or about one
 * they may read, by what it is about (an issue, a comment on one, a board,
 * a cycle, a document, a comment on one or a decision) and by the issue or
 * document its payload names. Someone taken off a private board stops
 * seeing what they were told about it there. Reads only tables the worker
 * may read too (issues, comments, cycles, boards, documents, their
 * comments, and decisions' boards).
 */
export function noticeVisibleTo(
  /** Who reads it; the row's own `user_id` when each row has its own reader. */
  viewerId: string | SQL = sql`${notifications}.user_id`,
): SQL {
  const entityId = sql`${notifications}.entity_id`;
  // The payload is parsed once per row, in the subquery below (`pn_.j`).
  const parsed = sql`pn_.j`;
  const issueId = asUuid(fieldOf(parsed, 'issueId'));
  const documentId = asUuid(fieldOf(parsed, 'documentId'));
  const board = sql`(case ${notifications}.entity_type
    when 'issue' then (select in_.project_id from issues in_ where in_.id = ${entityId})
    when 'comment' then (
      select in_.project_id from comments cn_ join issues in_ on in_.id = cn_.issue_id
       where cn_.id = ${entityId})
    when 'project' then ${entityId}
    when 'cycle' then (select yn_.project_id from cycles yn_ where yn_.id = ${entityId})
    when 'document' then (select dn_.project_id from documents dn_ where dn_.id = ${entityId})
    when 'document_comment' then (
      select dn_.project_id from document_comments dc_ join documents dn_ on dn_.id = dc_.document_id
       where dc_.id = ${entityId})
    when 'decision' then (
      select ${decisionBoard('en_')} from decisions en_ where en_.id = ${entityId})
    else null::uuid
  end)`;
  const namedDocBoard = sql`(select dn_.project_id from documents dn_ where dn_.id = ${documentId})`;
  // Where the workspace has never had a private board, nothing is hidden.
  return sql`(not ${workspaceHasPrivate(sql`${notifications}.workspace_id`)} or (
    select ${boardVisibleTo(viewerId, board)} and ${issueVisibleTo(viewerId, issueId)}
      and ${boardVisibleTo(viewerId, namedDocBoard)}
      from (select ${parsedPayload(sql`${notifications}.payload`)} as j offset 0) pn_))`;
}

/** Something a notice or a post can be about that sits on a board. */
export type BoardRef = {
  kind: 'issue' | 'comment' | 'project' | 'cycle' | 'document' | 'document_comment' | 'decision';
  id: string;
};

/** The key a `BoardRef` is found by in `privateBoardsOf`'s answer. */
export const boardRefKey = (ref: BoardRef) => `${ref.kind}:${ref.id.toLowerCase()}`;

/**
 * Of these refs, those on a private board, with who is on each such board:
 * two queries however many there are. A private board since deleted counts,
 * with those on it when it went. A ref on a public board, on none, or gone
 * is left out. Reads only what the worker may read as the API does
 * (as `noticeVisibleTo`).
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
  const rows = await db.execute<{
    kind: string;
    id: string;
    project_id: string;
    gone_members: string[] | null;
  }>(sql`
    select r_.kind, r_.id::text as id, b_.board::text as project_id,
           dp_.member_ids::text[] as gone_members
      from (values ${values}) as r_(kind, id)
      cross join lateral (select (case r_.kind
        when 'issue' then (select ir_.project_id from issues ir_ where ir_.id = r_.id)
        when 'comment' then (
          select ir_.project_id from comments cr_ join issues ir_ on ir_.id = cr_.issue_id
           where cr_.id = r_.id)
        when 'cycle' then (select yr_.project_id from cycles yr_ where yr_.id = r_.id)
        when 'project' then r_.id
        when 'document' then (select dr_.project_id from documents dr_ where dr_.id = r_.id)
        when 'document_comment' then (
          select dr_.project_id from document_comments cr_ join documents dr_ on dr_.id = cr_.document_id
           where cr_.id = r_.id)
        when 'decision' then (
          select ${decisionBoard('er_')} from decisions er_ where er_.id = r_.id)
      end) as board) b_
      left join projects pr_ on pr_.id = b_.board
      -- A private board since deleted keeps to those on it when it went.
      left join deleted_private_boards dp_ on dp_.project_id = b_.board
     where pr_.private or dp_.project_id is not null
  `);
  const gone = new Map<string, Set<string>>();
  for (const row of rows) {
    boardOf.set(`${row.kind}:${row.id}`, row.project_id);
    if (row.gone_members) gone.set(row.project_id, new Set(row.gone_members));
  }
  const boards = [...new Set(boardOf.values())];
  if (boards.length === 0) return { boardOf, people };
  const seats = await db
    .select({ projectId: projectMembers.projectId, userId: projectMembers.userId })
    .from(projectMembers)
    .where(inArray(projectMembers.projectId, boards));
  for (const board of boards) people.set(board, gone.get(board) ?? new Set());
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
  return asUuid(payloadField(sql`${table}.payload`, 'projectId'));
}

/**
 * True for an audit entry `viewerId` may read as far as boards go: not
 * about a private board they are not on, by what it is about or by a board
 * its payload names.
 */
export function auditEntryVisibleTo(viewerId: string, workspaceId?: string): SQL {
  // Where the workspace has never had a private board, nothing is hidden:
  // given the workspace, that is asked once for the whole statement.
  const where = workspaceId ?? sql`${auditEvents}.workspace_id`;
  return sql`(not ${workspaceHasPrivate(where)} or (
    ${boardVisibleTo(viewerId, boardOfEntry(auditEvents))}
    and ${boardVisibleTo(viewerId, boardNamedIn(auditEvents))}))`;
}
