import {
  boardStates,
  type Database,
  decisionDissents,
  decisionOptions,
  decisions,
  documents,
  hiddenBoardIds,
  issues,
  meetings,
  memberNow,
  minutes,
  minutesVersions,
  projects,
  publishedProofs,
  signupEntries,
  signupSheets,
  signupShifts,
  type Tx,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import {
  type ContributionCategory,
  dayIn,
  decisionKey,
  ISSUE_STATUSES,
  minutesStatement,
  periodBounds,
  shiftDay,
  tenRuledCount,
} from '@robis/shared';
import { and, asc, between, desc, eq, inArray, isNull } from 'drizzle-orm';
import type { Asked } from '../contribution/items.ts';
import { contributionCategories } from '../contribution/record.ts';
import type {
  YearbookBoard,
  YearbookContent,
  YearbookContribution,
  YearbookDecision,
  YearbookEvent,
  YearbookMinutes,
  YearbookProof,
} from './content.ts';
import { yearbookEvent } from './events.ts';

/**
 * What goes in a yearbook (X4), read for the admin who asked, under the
 * same rule as the workspace export: a private board they are not on
 * leaves nothing here, not its issues, its decisions nor minutes kept in
 * its documents. Every read is held to the workspace. Never read: direct
 * messages, chat channels and messages, email addresses, usernames,
 * secrets and tokens, nor who signed up for a sheet. People are named
 * only if they are members now.
 */

/** Days a yearbook's contribution records cover, at most: the record's own longest period. */
const RECORD_DAYS = 366;

const CATEGORY_COLUMN: Record<(typeof ISSUE_STATUSES)[number], string> = {
  TODO: 'To do',
  IN_PROGRESS: 'In progress',
  IN_REVIEW: 'In review',
  DONE: 'Done',
  CANCELED: 'Cancelled',
};

type Names = ReadonlyMap<string, string>;
const nameIn = (names: Names, id: string | null) => (id ? (names.get(id) ?? null) : null);
const visible = (hidden: ReadonlySet<string>, boardId: string | null) =>
  !boardId || !hidden.has(boardId);

async function boardsOf(tx: Tx, workspaceId: string, hidden: ReadonlySet<string>, names: Names) {
  const boardRows = (
    await tx
      .select()
      .from(projects)
      .where(eq(projects.workspaceId, workspaceId))
      .orderBy(asc(projects.name))
  ).filter((board) => !hidden.has(board.id));
  const stateRows = await tx
    .select()
    .from(boardStates)
    .where(eq(boardStates.workspaceId, workspaceId))
    .orderBy(asc(boardStates.position));
  const issueRows = await tx
    .select({
      projectId: issues.projectId,
      number: issues.number,
      title: issues.title,
      status: issues.status,
      stateId: issues.stateId,
      assigneeId: issues.assigneeId,
      priority: issues.priority,
      dueOn: issues.dueOn,
      position: issues.position,
    })
    .from(issues)
    .where(eq(issues.workspaceId, workspaceId));
  return boardRows.map((board): YearbookBoard => {
    const onBoard = issueRows
      .filter((issue) => issue.projectId === board.id)
      .sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0));
    const asIssue = (issue: (typeof onBoard)[number]) => ({
      key: `${board.key}-${issue.number}`,
      title: issue.title,
      assignee: nameIn(names, issue.assigneeId),
      priority: issue.priority,
      dueOn: issue.dueOn,
    });
    const columns = ISSUE_STATUSES.flatMap((category) => {
      const own = stateRows.filter((s) => s.projectId === board.id && s.category === category);
      const inCategory = onBoard.filter((issue) => issue.status === category);
      const plain = inCategory.filter((issue) => !own.some((s) => s.id === issue.stateId));
      const custom = own.map((s) => ({
        name: s.name,
        issues: inCategory.filter((issue) => issue.stateId === s.id).map(asIssue),
      }));
      const showPlain = own.length === 0 || plain.length > 0;
      return showPlain
        ? [{ name: CATEGORY_COLUMN[category], issues: plain.map(asIssue) }, ...custom]
        : custom;
    });
    return { key: board.key, name: board.name, archived: board.archived, columns };
  });
}

async function decisionsOf(tx: Tx, workspaceId: string, hidden: ReadonlySet<string>, names: Names) {
  const rows = (
    await tx
      .select()
      .from(decisions)
      .where(eq(decisions.workspaceId, workspaceId))
      .orderBy(desc(decisions.number))
  ).filter((d) => visible(hidden, d.projectId ?? d.formerBoardId));
  const options = await tx
    .select()
    .from(decisionOptions)
    .where(eq(decisionOptions.workspaceId, workspaceId))
    .orderBy(asc(decisionOptions.position));
  const dissent = await tx
    .select()
    .from(decisionDissents)
    .where(eq(decisionDissents.workspaceId, workspaceId))
    .orderBy(asc(decisionDissents.createdAt));
  return rows.map(
    (d): YearbookDecision => ({
      key: decisionKey(d.number),
      title: d.title,
      status: d.status,
      statement: d.statement,
      rationale: d.rationale,
      confidence: d.confidence,
      owner: nameIn(names, d.ownerId),
      decidedAt: d.decidedAt?.toISOString() ?? null,
      dissent: dissent
        .filter((x) => x.decisionId === d.id)
        .map((x) => ({
          kind: x.kind,
          author: nameIn(names, x.authorId),
          body: x.body,
          at: x.createdAt.toISOString(),
        })),
      options: options
        .filter((o) => o.decisionId === d.id)
        .map((o) => ({ label: o.label, chosen: o.chosen, reason: o.reason })),
    }),
  );
}

async function minutesOf(tx: Tx, workspaceId: string, hidden: ReadonlySet<string>) {
  const rows = await tx
    .select({
      minutesId: minutes.id,
      boardId: documents.projectId,
      meeting: meetings.title,
      startsAt: meetings.startsAt,
      version: minutesVersions.version,
      approvedAt: minutesVersions.approvedAt,
      text: minutesVersions.text,
      contentHash: minutesVersions.contentHash,
      signature: minutesVersions.signature,
      keyId: minutesVersions.keyId,
    })
    .from(minutesVersions)
    .innerJoin(minutes, eq(minutes.id, minutesVersions.minutesId))
    .innerJoin(meetings, eq(meetings.id, minutes.meetingId))
    .innerJoin(documents, eq(documents.id, minutes.documentId))
    .where(and(eq(minutesVersions.workspaceId, workspaceId), eq(minutes.workspaceId, workspaceId)))
    .orderBy(asc(meetings.startsAt), asc(minutesVersions.version));
  const byMinutes = new Map<string, YearbookMinutes>();
  for (const row of rows.filter((r) => visible(hidden, r.boardId))) {
    const approvedAt = row.approvedAt.toISOString();
    const entry = byMinutes.get(row.minutesId) ?? {
      meeting: row.meeting,
      startsAt: row.startsAt.toISOString(),
      versions: [],
    };
    entry.versions.push({
      version: row.version,
      approvedAt,
      text: row.text,
      contentHash: row.contentHash,
      statement: minutesStatement({
        minutesId: row.minutesId,
        version: row.version,
        contentHash: row.contentHash,
        approvedAt,
      }),
      signature: row.signature,
      keyId: row.keyId,
    });
    byMinutes.set(row.minutesId, entry);
  }
  return [...byMinutes.values()];
}

/**
 * Proof of work pages live now whose makers let search engines list them:
 * public already. An unlisted page's signed text holds its address, which
 * is its maker's to share, so it stays out.
 */
async function proofsOf(tx: Tx, workspaceId: string): Promise<YearbookProof[]> {
  const rows = await tx
    .select()
    .from(publishedProofs)
    .where(
      and(
        eq(publishedProofs.workspaceId, workspaceId),
        isNull(publishedProofs.unpublishedAt),
        eq(publishedProofs.listed, true),
      ),
    )
    .orderBy(asc(publishedProofs.publishedAt));
  return rows.flatMap((row) => {
    if (row.summary === null || row.signature === null) return [];
    const summary = JSON.parse(row.summary) as {
      person: { name: string };
      categories: YearbookProof['categories'];
    };
    return [
      {
        person: summary.person.name,
        from: row.periodFrom,
        to: row.periodTo,
        publishedAt: row.publishedAt.toISOString(),
        categories: summary.categories.map(({ category, count, minutes: spent }) => ({
          category,
          count,
          minutes: spent,
        })),
        summary: row.summary,
        signature: row.signature,
        keyId: row.keyId,
      },
    ];
  });
}

/**
 * Sign-up sheets held in the period, oldest first, as totals. Of each
 * sign-up only its shift, whether it waits and whether its hours stand
 * credited are read: never who it is.
 */
async function eventsOf(
  tx: Tx,
  workspaceId: string,
  period: { from: string; to: string },
): Promise<YearbookEvent[]> {
  const sheets = await tx
    .select({
      id: signupSheets.id,
      title: signupSheets.title,
      heldOn: signupSheets.heldOn,
      place: signupSheets.place,
    })
    .from(signupSheets)
    .where(
      and(
        eq(signupSheets.workspaceId, workspaceId),
        between(signupSheets.heldOn, period.from, period.to),
      ),
    )
    .orderBy(asc(signupSheets.heldOn), asc(signupSheets.title), asc(signupSheets.id));
  if (sheets.length === 0) return [];
  const sheetIds = sheets.map((sheet) => sheet.id);
  const shifts = await tx
    .select({
      id: signupShifts.id,
      sheetId: signupShifts.sheetId,
      spots: signupShifts.spots,
      quarters: signupShifts.quarters,
    })
    .from(signupShifts)
    .where(and(eq(signupShifts.workspaceId, workspaceId), inArray(signupShifts.sheetId, sheetIds)));
  const signups = await tx
    .select({
      sheetId: signupShifts.sheetId,
      shiftId: signupEntries.shiftId,
      waitlisted: signupEntries.waitlisted,
      creditedAt: signupEntries.creditedAt,
      serviceHoursId: signupEntries.serviceHoursId,
    })
    .from(signupEntries)
    .innerJoin(
      signupShifts,
      and(
        eq(signupShifts.id, signupEntries.shiftId),
        eq(signupShifts.workspaceId, signupEntries.workspaceId),
      ),
    )
    .where(
      and(eq(signupEntries.workspaceId, workspaceId), inArray(signupShifts.sheetId, sheetIds)),
    );
  return sheets.map((sheet) =>
    yearbookEvent(
      sheet,
      shifts.filter((shift) => shift.sheetId === sheet.id),
      signups.filter((signup) => signup.sheetId === sheet.id),
    ),
  );
}

type Member = { id: string; name: string };

async function contributionsOf(
  tx: Tx,
  workspaceId: string,
  viewerId: string,
  people: readonly Member[],
  period: { from: string; to: string },
): Promise<YearbookContribution[]> {
  const bounds = periodBounds(period.from, period.to);
  const records: YearbookContribution[] = [];
  for (const person of people) {
    const asked: Asked = {
      workspaceId,
      subjectId: person.id,
      viewerId,
      ...period,
      timeZone: 'UTC',
      ...bounds,
    };
    const categories = await contributionCategories(tx, asked);
    records.push({
      person: person.name,
      categories: categories.map(({ category, count, items }) => ({
        category: category as ContributionCategory,
        ...tenRuledCount(count ?? items.length),
      })),
    });
  }
  return records;
}

/** The period a yearbook's records cover: the workspace's life, up to a year, to today. */
function periodOf(createdAt: Date, now: Date) {
  const to = dayIn(now, 'UTC');
  const earliest = shiftDay(to, 1 - RECORD_DAYS);
  const born = dayIn(createdAt, 'UTC');
  return { from: born > earliest ? born : earliest, to };
}

/** Everything a yearbook holds, as `viewerId` may read it, from one moment. */
export function readYearbook(
  db: Database,
  workspaceId: string,
  viewerId: string,
  now = new Date(),
): Promise<YearbookContent> {
  return db.transaction(
    async (tx) => {
      const [workspace] = await tx
        .select({ name: workspaces.name, slug: workspaces.slug, createdAt: workspaces.createdAt })
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId));
      if (!workspace) throw new Error('workspace not found');
      const memberRows = await tx
        .select({ id: users.id, name: users.name, role: workspaceMembers.role, kind: users.kind })
        .from(workspaceMembers)
        .innerJoin(users, eq(users.id, workspaceMembers.userId))
        .where(and(eq(workspaceMembers.workspaceId, workspaceId), memberNow()))
        .orderBy(asc(users.name));
      const names = new Map(memberRows.map((m) => [m.id, m.name]));
      const people = memberRows.filter((m) => m.role !== 'GUEST' && m.kind === 'human');
      const hidden = await hiddenBoardIds(tx, workspaceId, viewerId);
      const period = periodOf(workspace.createdAt, now);
      return {
        workspace: { name: workspace.name, slug: workspace.slug },
        madeBy: nameIn(names, viewerId),
        madeAt: now.toISOString(),
        period,
        boards: await boardsOf(tx, workspaceId, hidden, names),
        decisions: await decisionsOf(tx, workspaceId, hidden, names),
        minutes: await minutesOf(tx, workspaceId, hidden),
        events: await eventsOf(tx, workspaceId, period),
        proofs: await proofsOf(tx, workspaceId),
        contributions: await contributionsOf(tx, workspaceId, viewerId, people, period),
      };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  );
}
