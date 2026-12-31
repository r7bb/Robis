import {
  type AuditActor,
  comments,
  customerRequests,
  type Database,
  decodeCursor,
  type Executor,
  encodeCursor,
  enqueue,
  FOREIGN_KEY_VIOLATION,
  issueLabels,
  issues,
  issueVisibleTo,
  mayReadIssue,
  NOTIFY_TRIAGE_ARRIVAL_JOB,
  pgErrorCode,
  projects,
  publishEvent,
  recordAgentChanges,
  recordAudit,
  seatOwnerOf,
  type TriageArrivalJob,
  type Tx,
  timeEntries,
  users,
  workspaces,
} from '@robis/database';
import {
  AWAITING_STATUS,
  asksApproval,
  type BoardFilter,
  CLOSED_STATUSES,
  type CreateIssueInput,
  can,
  checklistProgress,
  contracts,
  type DueFilter,
  type EstimateFilter,
  type EstimateScale,
  type IssueStatus,
  isUuid,
  NO_ASSIGNEE,
  NO_CYCLE,
  NO_LABEL,
  NO_MILESTONE,
  NO_RELEASE,
  NO_TYPE,
  positionBetween,
  seatToday,
  TRIAGE_JOB,
  type TriageJob,
  type UpdateIssueInput,
  WORKFLOW_TRIAGE_JOB,
  type WorkflowTriageJob,
  weekEnd,
} from '@robis/shared';
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  not,
  notExists,
  notInArray,
  type SQL,
  sql,
} from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import type { FastifyInstance } from 'fastify';
import { serve, shape } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { askerOf, tellApprovers } from '../issues/approval.ts';
import { FILED_VALUES, recordedValues } from '../issues/audit-values.ts';
import { queueBoardArrival } from '../issues/board-arrival.ts';
import {
  assertRequiredFilled,
  fieldFilterCondition,
  fieldValuesOf,
  fieldValuesSql,
  writeFieldValues,
} from '../issues/field-values.ts';
import { statusSinceSql, stuckCondition } from '../issues/status-since.ts';
import { statusHistory } from '../issues/status-times.ts';
import { labelFromType, typeOnFiling } from '../issues/types.ts';
import { waitingSql } from '../issues/waiting.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { withIdempotency } from '../plugins/idempotency.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { assertMayFileFor, linkIssue, risksOfIssue } from '../risks/issues.ts';
import type { SuggestionClient } from '../suggestions.ts';
import { activeAgentOf } from '../workflows/catalogue.ts';
import { assertCycleOn } from './cycles.ts';
import { assertParentAllowed, loadRelatives } from './issue-tree.ts';
import {
  applyIssueUpdate,
  assertAssignable,
  delegateOf,
  deleteIssueRow,
  queueAssignment,
} from './issue-writes.ts';
import { assertMilestoneOn } from './milestones.ts';
import { loadProject } from './projects.ts';
import { goesToTriage } from './triage-rules.ts';

/**
 * The model's possible duplicates without those on a board the viewer may
 * not read: the model knows every issue of the workspace, private boards'
 * too, and must not name one to someone who is not on its board. An id
 * that is no issue here is passed on as before.
 */
async function readableOnly<T extends { id: string }>(
  db: Executor,
  workspaceId: string,
  viewerId: string,
  found: readonly T[],
): Promise<T[]> {
  const ids = found.map((row) => row.id).filter(isUuid);
  if (ids.length === 0) return [...found];
  const rows = await db
    .select({ id: issues.id })
    .from(issues)
    .where(
      and(
        eq(issues.workspaceId, workspaceId),
        inArray(issues.id, ids),
        not(issueVisibleTo(viewerId, issues.id)),
      ),
    );
  const hidden = new Set(rows.map((row) => row.id));
  return found.filter((row) => !hidden.has(row.id));
}

/** How many issues a guest may suggest in a minute. */
const SUGGESTIONS_PER_MINUTE = 10;

/**
 * Tenant-scoped issue lookup, on a board the viewer may read. See the note
 * on `loadProject`: one on a private board they are not on is the same 404
 * as one that is not there, with the same words.
 */
async function loadIssue(db: Executor, workspaceId: string, issueId: string, viewerId: string) {
  if (!isUuid(issueId)) throw ApiError.notFound('Issue not found');

  const [issue] = await db
    .select()
    .from(issues)
    .where(
      and(
        eq(issues.id, issueId),
        eq(issues.workspaceId, workspaceId),
        issueVisibleTo(viewerId, issues.id),
      ),
    )
    .limit(1);

  if (!issue) throw ApiError.notFound('Issue not found');
  return issue;
}

/**
 * Have the workspace's triage agent, if it has one, look at a new issue
 * (B5). Queued in the transaction that files it, so there is no issue the
 * agent never hears of; not for an issue the agent filed itself. On a
 * board with triage on, the triage workflow (agent workflows, slice 3)
 * takes it instead while it is active, so an issue is never triaged twice.
 */
async function queueTriage(tx: Tx, job: TriageJob, filedBy: string, triageOn: boolean) {
  if (triageOn) {
    const workflowAgent = await activeAgentOf(tx, job.workspaceId, 'triage');
    if (workflowAgent) {
      if (workflowAgent !== filedBy) {
        const run: WorkflowTriageJob = job;
        await enqueue(tx, WORKFLOW_TRIAGE_JOB, run);
      }
      return;
    }
  }
  const [workspace] = await tx
    .select({ triageAgentId: workspaces.triageAgentId })
    .from(workspaces)
    .where(eq(workspaces.id, job.workspaceId))
    .limit(1);
  const agentId = workspace?.triageAgentId;
  if (agentId && agentId !== filedBy) await enqueue(tx, TRIAGE_JOB, job);
}

/**
 * A cycle or milestone removed between the check and the save: said as for
 * one not on this board, rather than a server error. (A release is held for
 * the save, so it cannot go meanwhile.) Anything else, as it was.
 */
function removedMeanwhile(input: UpdateIssueInput, error: unknown): unknown {
  if (pgErrorCode(error) !== FOREIGN_KEY_VIOLATION) return error;
  if (input.cycleId) return ApiError.badRequest('That cycle is not on this board', 'bad_cycle');
  if (input.milestoneId) {
    return ApiError.badRequest('That milestone is not on this board', 'bad_milestone');
  }
  return error;
}

/**
 * File an issue in the caller's transaction: take the project's next number,
 * check its parent, put it where it was asked (or at the top of the board),
 * and record it.
 */
export async function fileIssue(
  tx: Tx,
  actor: AuditActor,
  {
    user,
    workspaceId,
    projectId,
    input: asked,
    toTriage = false,
    onlyTriage = false,
    quiet = false,
    requestFormId = null,
    fromTemplate = false,
  }: {
    user: { id: string; kind: string };
    workspaceId: string;
    projectId: string;
    input: CreateIssueInput;
    /** Into the project's triage inbox rather than onto the board (see `goesToTriage`). */
    toTriage?: boolean;
    /** Only into triage: refused if the project has it off (a guest's suggestion). */
    onlyTriage?: boolean;
    /** Not told to the board's watchers: one of many brought in at once (an import). */
    quiet?: boolean;
    /** Sent through this project's public request form, by someone without an account. */
    requestFormId?: string | null;
    /** Filled from its type's starting template, as a person's new issue is. */
    fromTemplate?: boolean;
  },
) {
  const typed = await typeOnFiling(tx, { workspaceId, projectId }, asked, fromTemplate);
  const input = typed.input;
  // The tree lock before the project row, the order every parent change takes.
  if (input.parentId) {
    await assertParentAllowed(tx, {
      workspaceId,
      projectId,
      issueId: null,
      parentId: input.parentId,
    });
  }
  /*
   * Reserve the next issue number by incrementing the counter in place.
   * `UPDATE ... RETURNING` takes a row-level lock, so concurrent creates
   * in the same project queue behind each other and each gets a distinct
   * number. Reading the max issue number and adding one would race.
   */
  const [bumped] = await tx
    .update(projects)
    .set({ issueCounter: sql`${projects.issueCounter} + 1` })
    .where(and(eq(projects.id, projectId), eq(projects.workspaceId, workspaceId)))
    .returning({
      number: projects.issueCounter,
      key: projects.key,
      triageEnabled: projects.triageEnabled,
      requireApproval: projects.requireApproval,
    });

  if (!bumped) throw ApiError.notFound('Project not found');
  // Asked before the transaction; the project row is held now, so triage
  // turned off in between is seen here rather than leaving an orphan inbox.
  const waits = waitsInTriage(toTriage, onlyTriage, bumped.triageEnabled);

  // A new card goes where it was asked to (added in a gap between two
  // cards), else to the top of the board: before the project's first.
  const position = input.position ?? (await topPosition(tx, projectId));
  const filed = statusOnFiling(actor, input.status, {
    waits,
    quiet,
    requireApproval: bumped.requireApproval,
  });

  const [created] = await tx
    .insert(issues)
    .values({
      // Falls back to the database default when the client did not
      // choose one.
      ...(input.id ? { id: input.id } : {}),
      workspaceId,
      projectId,
      number: bumped.number,
      title: input.title,
      description: input.description ?? null,
      // Waiting in triage, it is not yet anyone's or anywhere on the board.
      ...filed,
      priority: input.priority,
      assigneeId: waits ? null : (input.assigneeId ?? null),
      triageEnteredAt: waits ? new Date() : null,
      dueOn: input.dueOn ?? null,
      estimateMinutes: input.estimateMinutes ?? null,
      estimatePoints: input.estimatePoints ?? null,
      parentId: input.parentId ?? null,
      typeId: typed.typeId,
      delegateId: delegateOf(user),
      position,
      requestFormId,
      createdBy: user.id,
    })
    .returning()
    .catch((error: unknown) => {
      // An id the client chose that some issue already has, in this
      // workspace or another: refused plainly, never a server error, and
      // without saying where the other one is.
      if (input.id && pgErrorCode(error) === '23505') {
        throw ApiError.conflict('That issue id is already taken', 'issue_id_taken');
      }
      throw error;
    });

  // What it was filed with (R1), for Rewind: every enumerated field, the
  // person given it beside the event; never its description.
  const recorded = recordedValues(created!, FILED_VALUES);
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'issue',
    entityId: created!.id,
    eventType: 'issue.created',
    payload: {
      key: `${bumped.key}-${bumped.number}`,
      title: created!.title,
      projectId,
      ...(waits ? { triage: true } : {}),
      ...recorded.payload,
    },
    ...recorded.beside,
  });
  if (filed.approvalAskedAt) {
    await tellApprovers(tx, actor, {
      workspaceId,
      projectId,
      issueId: created!.id,
      issueKey: `${bumped.key}-${bumped.number}`,
      title: created!.title,
      askedAt: filed.approvalAskedAt,
    });
  }
  // Its type's template's labels, and those asked for as it is filed (quick capture's #label).
  await labelFromType(
    tx,
    actor,
    { workspaceId, issueId: created!.id },
    typed.labelIds,
    asked.labelIds,
  );
  await queueTriage(tx, { workspaceId, issueId: created!.id }, user.id, bumped.triageEnabled);
  await queueArrival(tx, { issueId: created!.id, projectId, actorId: user.id, waits, quiet });
  await queueAssignment(tx, actor, created!.id, created!.assigneeId);
  if (user.kind === 'agent') {
    await recordAgentChanges(tx, [
      {
        workspaceId,
        agentId: user.id,
        entityType: 'issue',
        entityId: created!.id,
        field: 'created',
        before: null,
        after: null,
      },
    ]);
  }

  return { ...created!, key: `${bumped.key}-${bumped.number}` };
}

/**
 * The status a new issue is filed with: To do while it waits in triage; on a
 * board that asks for approval, filed straight into Done it waits in review
 * like any move into Done (history brought in by an import stays done).
 */
function statusOnFiling(
  actor: AuditActor,
  asked: IssueStatus,
  { waits, quiet, requireApproval }: { waits: boolean; quiet: boolean; requireApproval: boolean },
): { status: IssueStatus; approvalAskedAt: Date | null; approvalAskedBy: string | null } {
  if (waits) return { status: 'TODO', approvalAskedAt: null, approvalAskedBy: null };
  if (!quiet && asksApproval(requireApproval, 'TODO', asked)) {
    return {
      status: AWAITING_STATUS,
      approvalAskedAt: new Date(),
      approvalAskedBy: askerOf(actor),
    };
  }
  return { status: asked, approvalAskedAt: null, approvalAskedBy: null };
}

/** A key above every card on a project's board. */
async function topPosition(tx: Tx, projectId: string): Promise<string> {
  const [first] = await tx
    .select({ position: issues.position })
    .from(issues)
    .where(eq(issues.projectId, projectId))
    .orderBy(asc(issues.position))
    .limit(1);
  return positionBetween(null, first?.position ?? null);
}

/**
 * Who hears a new issue arrived: into triage, whoever's week it is on the
 * board's rota; straight onto the board, whoever watches it (from triage,
 * they hear on acceptance), unless it is one of many brought in at once.
 */
async function queueArrival(
  tx: Tx,
  {
    issueId,
    projectId,
    actorId,
    waits,
    quiet,
  }: { issueId: string; projectId: string; actorId: string; waits: boolean; quiet: boolean },
) {
  if (waits) {
    const arrival: TriageArrivalJob = { issueId };
    await enqueue(tx, NOTIFY_TRIAGE_ARRIVAL_JOB, arrival);
  } else if (!quiet) {
    await queueBoardArrival(tx, { issueId, projectId, actorId });
  }
}

/** Whether a new issue waits in triage, as the held project row has it now. */
function waitsInTriage(asked: boolean, onlyThere: boolean, triageOn: boolean): boolean {
  if (onlyThere && !triageOn) {
    throw ApiError.forbidden('This board takes suggestions only while its triage is on');
  }
  return asked && triageOn;
}

/**
 * A guest's suggestion as it is filed: its words and nothing else. Where it
 * sits, who has it, what it is part of and when it is due are a member's to
 * decide when they accept it.
 */
function guestSuggestion(body: CreateIssueInput): CreateIssueInput {
  // No id of the guest's choosing: a guest has no offline queue that needs one.
  return {
    title: body.title,
    ...(body.description ? { description: body.description } : {}),
    status: 'TODO',
    priority: 'NONE',
    triage: true,
  };
}

/** The due filter as a condition, as `matchesDue` reads it on the device. */
function dueCondition(due: DueFilter, today: string): SQL {
  if (due === 'none') return isNull(issues.dueOn);
  if (due === 'today') return eq(issues.dueOn, today);
  if (due === 'week')
    return and(gte(issues.dueOn, today), lte(issues.dueOn, weekEnd(today))) as SQL;
  return and(lt(issues.dueOn, today), notInArray(issues.status, [...CLOSED_STATUSES])) as SQL;
}

/**
 * The estimate filter as a condition, as `matchesEstimate` reads it on the
 * device: on the board's own scale, minutes or points. Points are not time,
 * so on a points or sizes board nothing is over its estimate.
 */
function estimateCondition(estimate: EstimateFilter, scale: EstimateScale): SQL {
  const column = scale === 'time' ? issues.estimateMinutes : issues.estimatePoints;
  if (estimate === 'none') return isNull(column);
  if (estimate === 'set') return isNotNull(column);
  if (scale !== 'time') return sql`false`;
  // Over it: more logged against the issue than it was estimated to take.
  return sql`${issues.estimateMinutes} < (
    select coalesce(sum(${timeEntries.minutes}), 0) from ${timeEntries}
    where ${timeEntries.issueId} = ${issues.id}
  )`;
}

/** What the board's filter asks of the list, as conditions on the issues. */
function listFilters(
  db: Database,
  workspaceId: string,
  projectId: string,
  query: BoardFilter,
  today: string = new Date().toISOString().slice(0, 10),
  scale: EstimateScale = 'time',
): SQL[] {
  const filters: SQL[] = [
    eq(issues.projectId, projectId),
    eq(issues.workspaceId, workspaceId),
    // Waiting in triage is not on the board yet: the inbox lists it.
    isNull(issues.triageEnteredAt),
  ];
  if (query.status) filters.push(eq(issues.status, query.status));
  if (query.assigneeId) filters.push(idOrNone(issues.assigneeId, query.assigneeId, NO_ASSIGNEE));
  if (query.priority) filters.push(eq(issues.priority, query.priority));
  if (query.cycleId) filters.push(idOrNone(issues.cycleId, query.cycleId, NO_CYCLE));
  if (query.releaseId) filters.push(idOrNone(issues.releaseId, query.releaseId, NO_RELEASE));
  if (query.milestoneId) {
    filters.push(idOrNone(issues.milestoneId, query.milestoneId, NO_MILESTONE));
  }
  if (query.type) filters.push(idOrNone(issues.typeId, query.type, NO_TYPE));
  if (query.carried) filters.push(gt(issues.carriedOver, 0));
  if (query.stuck) filters.push(stuckCondition());
  if (query.blocked) filters.push(blockedCondition(query.blocked));
  if (query.due) filters.push(dueCondition(query.due, today));
  if (query.estimate) filters.push(estimateCondition(query.estimate, scale));
  // Waiting for an approver: asked, and still in review.
  if (query.awaiting) {
    filters.push(isNotNull(issues.approvalAskedAt), eq(issues.status, AWAITING_STATUS));
  }
  if (query.labelId) filters.push(labelCondition(db, workspaceId, query.labelId));
  if (query.customerId) filters.push(customerCondition(db, workspaceId, query.customerId));
  return filters;
}

/** Held up, or not, by another issue not yet done or canceled. */
function blockedCondition(blocked: 'yes' | 'no'): SQL {
  return blocked === 'yes' ? waitingSql() : sql`not ${waitingSql()}`;
}

/** A column holding this id, or, for the word meaning none, holding nothing. */
function idOrNone(column: AnyPgColumn, value: string, none: string): SQL {
  return value === none ? isNull(column) : eq(column, value);
}

/** Issues carrying a label, or (for `none`) carrying no label at all. */
function labelCondition(db: Database, workspaceId: string, labelId: string): SQL {
  if (labelId === NO_LABEL) {
    return notExists(
      db
        .select({ one: sql`1` })
        .from(issueLabels)
        .where(and(eq(issueLabels.issueId, issues.id), eq(issueLabels.workspaceId, workspaceId))),
    );
  }
  return inArray(
    issues.id,
    db
      .select({ id: issueLabels.issueId })
      .from(issueLabels)
      .where(and(eq(issueLabels.labelId, labelId), eq(issueLabels.workspaceId, workspaceId))),
  );
}

/** Issues a customer asked for. */
function customerCondition(db: Database, workspaceId: string, customerId: string): SQL {
  return inArray(
    issues.id,
    db
      .select({ id: customerRequests.issueId })
      .from(customerRequests)
      .where(
        and(
          eq(customerRequests.customerId, customerId),
          eq(customerRequests.workspaceId, workspaceId),
        ),
      ),
  );
}

export async function issueRoutes(
  app: FastifyInstance,
  opts: { db: Database; suggestions: SuggestionClient },
) {
  const { db, suggestions } = opts;
  // Guests are the least trusted who may write: a few suggestions a minute is plenty.
  const suggestLimit = rateLimit({
    name: 'issue-suggest',
    limit: SUGGESTIONS_PER_MINUTE,
    windowMs: 60_000,
  });

  /**
   * Issues that look like the one being written.
   *
   * A GET with the draft in the query string rather than a POST: it reads
   * nothing and changes nothing, so it should be cacheable and safe to
   * retry. The title is short by schema, so it fits.
   *
   * Membership is checked here, by the same `requireMembership` as every
   * other route. The ML service trusts whatever workspace id it is handed,
   * so this is the only place that decides whether the caller may ask.
   */
  /*
   * Both hints for a draft, from one call to the suggestion service per
   * settled title (stage 3, item 27). Caught here as well as inside the
   * client: whatever the client is, and however it breaks, a person filing
   * an issue never sees an error from a hint.
   */
  serve(
    app,
    contracts['issues.suggestions'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { query }) => {
      const { workspaceId } = currentMembership(request);

      try {
        const { similar, triage } = await suggestions.suggest(
          workspaceId,
          query.title,
          query.description,
          { requestId: request.id },
        );
        return {
          similar: await readableOnly(db, workspaceId, currentUser(request).id, similar),
          suggestion: triage,
        };
      } catch (error) {
        request.log.warn({ err: error }, 'suggestion lookup failed');
        return { similar: [], suggestion: null };
      }
    },
  );

  serve(
    app,
    contracts['issues.list'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params: { projectId }, query }) => {
      const { workspaceId } = currentMembership(request);

      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);

      const filters = listFilters(
        db,
        workspaceId,
        projectId,
        query,
        query.today,
        project.estimateScale,
      );
      if (Boolean(query.field) !== Boolean(query.fieldValue)) {
        throw ApiError.badRequest('Name both the field and the value to list by', 'bad_field');
      }
      if (query.field && query.fieldValue) {
        filters.push(
          await fieldFilterCondition(
            db,
            { workspaceId, projectId: project.id },
            issues.id,
            query.field,
            query.fieldValue,
          ),
        );
      }

      /*
       * Keyset paging: take rows strictly "after" the cursor in the sort
       * order, rather than skipping a count. `(created_at, id) < (...)` is a
       * row comparison, which Postgres can satisfy straight from the
       * composite index -- and `id` is the tiebreaker, because two issues
       * created in the same millisecond would otherwise page unstably.
       */
      const cursorId = decodeCursor(query.cursor);
      if (cursorId) {
        // The sort key is read back from the row rather than carried in the
        // cursor, so no timestamp precision is lost in transit.
        filters.push(
          // The cursor row is read only in this workspace and only if the reader may read it.
          sql`(${issues.createdAt}, ${issues.id}) < (
            select c_.created_at, c_.id from issues c_
             where c_.id = ${cursorId}::uuid and c_.workspace_id = ${workspaceId}
               and ${issueVisibleTo(currentUser(request).id, sql`c_.id`)}
          )`,
        );
      }

      const rows = await db
        .select({
          id: issues.id,
          // The offline store keys rows by project, so the client needs this
          // even though it is implied by the request path.
          projectId: issues.projectId,
          number: issues.number,
          title: issues.title,
          status: issues.status,
          stateId: issues.stateId,
          priority: issues.priority,
          prioritySince: issues.prioritySince,
          assigneeId: issues.assigneeId,
          position: issues.position,
          dueOn: issues.dueOn,
          estimateMinutes: issues.estimateMinutes,
          estimatePoints: issues.estimatePoints,
          parentId: issues.parentId,
          typeId: issues.typeId,
          cycleId: issues.cycleId,
          milestoneId: issues.milestoneId,
          releaseId: issues.releaseId,
          carriedOver: issues.carriedOver,
          approvalAskedAt: issues.approvalAskedAt,
          assigneeName: users.name,
          createdAt: issues.createdAt,
          updatedAt: issues.updatedAt,
          /*
           * Each card's labels, time logged, comments and customers, read with the row:
           * one round trip for the page rather than one for each, which
           * every open board pays again on each change it hears. Each is an
           * index lookup by issue (issue_labels' key, time_entries_issue_idx,
           * comments_issue_id_idx, customer_requests_issue_idx), and an issue
           * belongs to this workspace.
           */
          labelIds: sql<
            string[]
          >`coalesce((select array_agg(il.label_id) from ${issueLabels} il where il.issue_id = ${issues.id}), '{}')`,
          loggedMinutes: sql<number>`coalesce((select sum(te.minutes) from ${timeEntries} te where te.issue_id = ${issues.id}), 0)::int`,
          commentCount: sql<number>`(select count(*) from ${comments} c where c.issue_id = ${issues.id})::int`,
          customerIds: sql<
            string[]
          >`coalesce((select array_agg(cr.customer_id order by cr.created_at, cr.customer_id) from ${customerRequests} cr where cr.issue_id = ${issues.id}), '{}')`,
          statusSince: statusSinceSql(),
          completedAt: issues.completedAt,
          // Its values for the board's own fields, by the table's key.
          fields: fieldValuesSql(issues.id),
          // Read to count its checklist for the card; the words stay here.
          description: issues.description,
        })
        .from(issues)
        .leftJoin(users, eq(users.id, issues.assigneeId))
        .where(and(...filters))
        .orderBy(desc(issues.createdAt), desc(issues.id))
        .limit(query.limit);

      const last = rows.at(-1);
      return {
        issues: rows.map(({ description, ...r }) => ({
          ...r,
          key: `${project.key}-${r.number}`,
          customerCount: r.customerIds.length,
          checklist: checklistProgress(description),
        })),
        // A full page implies there may be more; a short page is the end.
        nextCursor: rows.length === query.limit && last ? encodeCursor(last.id) : null,
      };
    },
  );

  serve(
    app,
    contracts['issues.create'],
    // Guests too, to suggest one where triage is on; see `guestSuggestion`.
    { preHandler: [requireAuth, requireMembership(db, 'issue:submit')] },
    async (request, { params: { projectId }, body }, reply) => {
      const user = currentUser(request);
      const { workspaceId, role } = currentMembership(request);

      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      const suggesting = !can(role, 'issue:create');
      if (suggesting && !project.triageEnabled) {
        throw ApiError.forbidden('This board takes suggestions only while its triage is on');
      }
      if (suggesting) await suggestLimit.call(app, request, reply, () => undefined);
      const input = suggesting ? guestSuggestion(body) : body;
      const toTriage =
        suggesting ||
        goesToTriage(project, {
          kind: user.kind,
          viaToken: Boolean(request.personalToken || request.agentToken),
          asked: input.triage === true,
        });
      if (input.assigneeId) await assertAssignable(db, workspaceId, input.assigneeId);
      // Asked of the body, so a guest asking for one is refused rather than ignored.
      if (body.riskId)
        await assertMayFileFor(db, workspaceId, { role, kind: user.kind }, body.riskId);

      return withIdempotency(db, request, reply, 201, async () => {
        const issue = await db.transaction(async (tx) => {
          const filed = await fileIssue(tx, auditActor(request), {
            user,
            workspaceId,
            projectId,
            input,
            toTriage,
            onlyTriage: suggesting,
            fromTemplate: true,
          });
          // Its fields' values, set as it is filed: its filing is their history.
          const at = { workspaceId, projectId: filed.projectId, issueId: filed.id };
          const where = { ...at, issueKey: filed.key, title: filed.title, record: false };
          await writeFieldValues(tx, auditActor(request), where, input.fields);
          // Filed as Done, or as Done held for approval: its required fields first.
          if ((filed.status === 'DONE' || filed.approvalAskedAt) && !filed.triageEnteredAt) {
            await assertRequiredFilled(tx, at);
          }
          // Made to reduce a risk: linked with it, or neither is kept.
          if (input.riskId) {
            const writer = { ...auditActor(request), id: user.id };
            await linkIssue(tx, workspaceId, writer, input.riskId, filed);
          }
          return {
            ...filed,
            fields: input.fields ? await fieldValuesOf(tx, workspaceId, filed.id) : {},
          };
        });

        await publishEvent(db, {
          type: 'issue.created',
          workspaceId,
          projectId,
          issueId: issue.id,
          actorId: user.id,
        });
        if (input.riskId) {
          await publishEvent(db, { type: 'risks.changed', workspaceId, actorId: null });
        }

        return shape(contracts['issues.create'], { issue });
      });
    },
  );

  serve(
    app,
    contracts['issues.get'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params: { issueId } }) => {
      const { workspaceId } = currentMembership(request);

      const issue = await loadIssue(db, workspaceId, issueId, currentUser(request).id);
      const project = await loadProject(db, workspaceId, issue.projectId, currentUser(request).id);
      const tagged = await db
        .select({ labelId: issueLabels.labelId })
        .from(issueLabels)
        .where(and(eq(issueLabels.issueId, issueId), eq(issueLabels.workspaceId, workspaceId)));

      const relatives = await loadRelatives(db, {
        workspaceId,
        issueId,
        parentId: issue.parentId,
        duplicateOfId: issue.duplicateOfId,
        projectKey: project.key,
        viewerId: currentUser(request).id,
      });
      const history = await statusHistory(db, issue);
      const fields = await fieldValuesOf(db, workspaceId, issueId);
      const ownerSeat = await seatOwnerOf(db, workspaceId, issue.ownerSeatId, seatToday());
      const reduces = await risksOfIssue(db, workspaceId, issueId);

      return {
        issue: {
          ...issue,
          key: `${project.key}-${issue.number}`,
          // The original it copies, only where the reader may read it.
          duplicateOfId: relatives.duplicateOf ? issue.duplicateOfId : null,
          labelIds: tagged.map((t) => t.labelId),
          ...relatives,
          ...history,
          fields,
          ownerSeat,
          risks: reduces,
        },
      };
    },
  );

  serve(
    app,
    contracts['issues.update'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update')] },
    async (request, { params: { issueId }, body: input }, reply) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);

      const before = await loadIssue(db, workspaceId, issueId, currentUser(request).id);

      if (input.assigneeId) await assertAssignable(db, workspaceId, input.assigneeId);
      // A cycle of its own board only: another board's, or another workspace's, is not found.
      if (input.cycleId) await assertCycleOn(db, workspaceId, before.projectId, input.cycleId);
      // A milestone of its own board only, as a cycle.
      if (input.milestoneId) {
        await assertMilestoneOn(db, workspaceId, before.projectId, input.milestoneId);
      }

      // The key is resolved and stored now rather than joined at read time,
      // so the entry still names the issue after the issue is deleted.
      const project = await loadProject(db, workspaceId, before.projectId, currentUser(request).id);

      return withIdempotency(db, request, reply, 200, async () => {
        const updated = await db
          .transaction(async (tx) => {
            if (input.parentId) {
              await assertParentAllowed(tx, {
                workspaceId,
                projectId: before.projectId,
                issueId,
                parentId: input.parentId,
              });
            }
            return applyIssueUpdate(tx, auditActor(request), {
              workspaceId,
              issueId,
              input,
              delegateId: delegateOf(user),
              issueKey: `${project.key}-${before.number}`,
              title: before.title,
              previous: before,
              checkRequired: true,
            });
          })
          .catch((error: unknown) => {
            throw removedMeanwhile(input, error);
          });
        const fields = await fieldValuesOf(db, workspaceId, issueId);

        await publishEvent(db, {
          type: 'issue.updated',
          workspaceId,
          projectId: before.projectId,
          issueId: issueId,
          actorId: user.id,
        });

        // With its key, as the other issue answers have it.
        // The original it copies, only where the reader may read it.
        const original =
          updated.duplicateOfId &&
          (await mayReadIssue(db, workspaceId, updated.duplicateOfId, user.id))
            ? updated.duplicateOfId
            : null;
        return shape(contracts['issues.update'], {
          issue: {
            ...updated,
            duplicateOfId: original,
            key: `${project.key}-${updated.number}`,
            fields,
          },
        });
      });
    },
  );

  serve(
    app,
    contracts['issues.delete'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:delete')] },
    async (request, { params: { issueId } }) => {
      const { workspaceId } = currentMembership(request);

      const issue = await loadIssue(db, workspaceId, issueId, currentUser(request).id);
      const project = await loadProject(db, workspaceId, issue.projectId, currentUser(request).id);

      await db.transaction(async (tx) => {
        const deleted = await deleteIssueRow(tx, auditActor(request), {
          workspaceId,
          issueId,
          key: `${project.key}-${issue.number}`,
          title: issue.title,
        });
        // A concurrent delete got there first and recorded it.
        if (!deleted) throw ApiError.notFound('Issue not found');
      });

      await publishEvent(db, {
        type: 'issue.deleted',
        workspaceId,
        projectId: issue.projectId,
        issueId,
        actorId: currentUser(request).id,
      });

      return undefined;
    },
  );
}
