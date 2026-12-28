import {
  closedStatusList,
  cycles,
  decisions,
  type Executor,
  issueLabels,
  issues,
  issueTypes,
  labels,
  milestones,
  retros,
} from '@robis/database';
import {
  decisionKey,
  type ProjectReport,
  REPORT_CYCLES_MAX,
  REPORT_DECISIONS_MAX,
  REPORT_OPEN_SHOWN,
  REPORT_RETROS_MAX,
} from '@robis/shared';
import {
  and,
  asc,
  between,
  count,
  desc,
  eq,
  gte,
  isNull,
  lte,
  ne,
  type SQL,
  sql,
} from 'drizzle-orm';
import { tryNextOf } from '../retros/store.ts';
import { CYCLE_COUNTS } from '../routes/cycle-counts.ts';
import { milestonesOf } from '../routes/milestones.ts';

/**
 * A board's report, read in a fixed handful of queries however big the
 * board is (none per row): every one kept to the workspace and the board.
 * The caller has checked the board is the reader's to read, so everything
 * on it is too. Finished work is counted by label and by type; the people
 * who did it only as how many, never who did how much.
 */

export type ReportBoard = { id: string; key: string; name: string; createdAt: Date };
export type ReportPeriod = { from: Date; to: Date };

/** The board's own issues, on the board (not waiting in triage). */
const onBoard = (workspaceId: string, projectId: string) =>
  and(
    eq(issues.workspaceId, workspaceId),
    eq(issues.projectId, projectId),
    isNull(issues.triageEnteredAt),
  );

/** Issues moved to done in the period. */
const finishedIn = (workspaceId: string, projectId: string, period: ReportPeriod) =>
  and(
    onBoard(workspaceId, projectId),
    eq(issues.status, 'DONE'),
    between(issues.completedAt, period.from, period.to),
  ) as SQL;

/** A calendar day of an instant, as cycles keep their days. */
const dayOf = (at: Date) => at.toISOString().slice(0, 10);

async function finishedCounts(
  db: Executor,
  workspaceId: string,
  projectId: string,
  period: ReportPeriod,
): Promise<ProjectReport['finished']> {
  const where = finishedIn(workspaceId, projectId, period);
  const [totals, byLabel, byType] = await Promise.all([
    db
      .select({
        total: count(),
        people: sql<number>`count(distinct ${issues.assigneeId})::int`,
        untyped: sql<number>`(count(*) filter (where ${issues.typeId} is null))::int`,
        unlabelled: sql<number>`(count(*) filter (where not exists (
          select 1 from ${issueLabels} where ${issueLabels.issueId} = ${issues.id}
        )))::int`,
      })
      .from(issues)
      .where(where),
    db
      .select({ name: labels.name, count: count() })
      .from(issues)
      .innerJoin(
        issueLabels,
        and(eq(issueLabels.issueId, issues.id), eq(issueLabels.workspaceId, workspaceId)),
      )
      .innerJoin(
        labels,
        and(eq(labels.id, issueLabels.labelId), eq(labels.workspaceId, workspaceId)),
      )
      .where(where)
      .groupBy(labels.id, labels.name)
      .orderBy(desc(count()), asc(labels.name)),
    db
      .select({ name: issueTypes.name, count: count() })
      .from(issues)
      .innerJoin(
        issueTypes,
        and(eq(issueTypes.id, issues.typeId), eq(issueTypes.workspaceId, workspaceId)),
      )
      .where(where)
      .groupBy(issueTypes.id, issueTypes.name)
      .orderBy(desc(count()), asc(issueTypes.name)),
  ]);
  const [row] = totals;
  return {
    total: row?.total ?? 0,
    people: row?.people ?? 0,
    untyped: row?.untyped ?? 0,
    unlabelled: row?.unlabelled ?? 0,
    byLabel,
    byType,
  };
}

function decisionsIn(db: Executor, workspaceId: string, projectId: string, period: ReportPeriod) {
  return db
    .select({
      id: decisions.id,
      number: decisions.number,
      title: decisions.title,
      status: decisions.status,
      decidedAt: decisions.decidedAt,
    })
    .from(decisions)
    .where(
      and(
        eq(decisions.workspaceId, workspaceId),
        eq(decisions.projectId, projectId),
        ne(decisions.status, 'proposed'),
        between(decisions.decidedAt, period.from, period.to),
      ),
    )
    .orderBy(asc(decisions.decidedAt), asc(decisions.number))
    .limit(REPORT_DECISIONS_MAX);
}

function cyclesIn(db: Executor, workspaceId: string, projectId: string, period: ReportPeriod) {
  return db
    .select(CYCLE_COUNTS)
    .from(cycles)
    .leftJoin(issues, and(eq(issues.cycleId, cycles.id), eq(issues.workspaceId, workspaceId)))
    .where(
      and(
        eq(cycles.workspaceId, workspaceId),
        eq(cycles.projectId, projectId),
        lte(cycles.startsOn, dayOf(period.to)),
        gte(cycles.endsOn, dayOf(period.from)),
      ),
    )
    .groupBy(cycles.id)
    .orderBy(asc(cycles.startsOn), asc(cycles.id))
    .limit(REPORT_CYCLES_MAX);
}

/** The cycle under way today on its own calendar, if one is. */
async function currentCycleOf(db: Executor, workspaceId: string, projectId: string) {
  const today = sql`(now() at time zone ${cycles.timeZone})::date`;
  const [row] = await db
    .select({
      id: cycles.id,
      name: cycles.name,
      startsOn: cycles.startsOn,
      endsOn: cycles.endsOn,
    })
    .from(cycles)
    .where(
      and(
        eq(cycles.workspaceId, workspaceId),
        eq(cycles.projectId, projectId),
        sql`${cycles.startsOn} <= ${today} and ${cycles.endsOn} >= ${today}`,
      ),
    )
    .orderBy(asc(cycles.startsOn))
    .limit(1);
  return row ?? null;
}

async function retrosIn(
  db: Executor,
  workspaceId: string,
  projectId: string,
  period: ReportPeriod,
) {
  const rows = await db
    .select({
      id: retros.id,
      subjectName: sql<string>`coalesce(${cycles.name}, ${milestones.name}, '')`,
      createdAt: retros.createdAt,
      closedAt: retros.closedAt,
    })
    .from(retros)
    .leftJoin(cycles, eq(cycles.id, retros.cycleId))
    .leftJoin(milestones, eq(milestones.id, retros.milestoneId))
    .where(
      and(
        eq(retros.workspaceId, workspaceId),
        eq(retros.projectId, projectId),
        between(retros.createdAt, period.from, period.to),
      ),
    )
    .orderBy(asc(retros.createdAt), asc(retros.id))
    .limit(REPORT_RETROS_MAX);
  const cards = await tryNextOf(
    db,
    workspaceId,
    rows.map((row) => row.id),
  );
  return rows.map((row) => ({ ...row, tryNext: cards.get(row.id) ?? [] }));
}

async function openNow(db: Executor, board: ReportBoard, workspaceId: string) {
  const open = and(
    onBoard(workspaceId, board.id),
    sql`${issues.status} not in ${closedStatusList}`,
  );
  const [[total], oldest] = await Promise.all([
    db.select({ n: count() }).from(issues).where(open),
    db
      .select({
        id: issues.id,
        number: issues.number,
        title: issues.title,
        status: issues.status,
        createdAt: issues.createdAt,
      })
      .from(issues)
      .where(open)
      .orderBy(asc(issues.createdAt), asc(issues.id))
      .limit(REPORT_OPEN_SHOWN),
  ]);
  return {
    count: total?.n ?? 0,
    oldest: oldest.map(({ number, ...issue }) => ({ ...issue, key: `${board.key}-${number}` })),
  };
}

/** The whole report for a board the reader may read, over the period. */
export async function boardReport(
  db: Executor,
  workspaceId: string,
  board: ReportBoard,
  period: ReportPeriod,
): Promise<ProjectReport> {
  const [allMilestones, decided, finished, cycleRows, current, held, open] = await Promise.all([
    milestonesOf(db, workspaceId, board.id),
    decisionsIn(db, workspaceId, board.id, period),
    finishedCounts(db, workspaceId, board.id, period),
    cyclesIn(db, workspaceId, board.id, period),
    currentCycleOf(db, workspaceId, board.id),
    retrosIn(db, workspaceId, board.id, period),
    openNow(db, board, workspaceId),
  ]);
  return {
    board,
    period,
    currentCycle: current,
    milestones: allMilestones.map((m) => ({
      id: m.id,
      name: m.name,
      targetOn: m.targetOn,
      total: m.total,
      done: m.done,
      finished: m.total > 0 && m.done === m.total,
    })),
    decisions: decided.map(({ number, decidedAt, ...decision }) => ({
      ...decision,
      key: decisionKey(number),
      // Never null past proposed: the database holds a decided one to its day.
      decidedAt: decidedAt ?? period.from,
    })),
    finished,
    cycles: cycleRows.map((cycle) => ({
      id: cycle.id,
      name: cycle.name,
      startsOn: cycle.startsOn,
      endsOn: cycle.endsOn,
      planned: cycle.total - cycle.canceled,
      finished: cycle.done,
    })),
    retros: held,
    open,
  };
}
