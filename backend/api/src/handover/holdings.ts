import {
  closedStatusList,
  decisions,
  type Executor,
  issues,
  meetings,
  projectRowVisibleTo,
  projects,
} from '@robis/database';
import { decisionKey, HANDOVER_ITEMS_MAX, type Holdings } from '@robis/shared';
import { and, asc, eq, gte, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { decisionVisibleTo } from '../decisions/store.ts';
import { withNext } from '../meetings/schedule.ts';

/**
 * What someone holds in a workspace before they leave it: their open
 * issues, the decisions they own with a day to look at them again, and the
 * meetings they organise that are still to come. Each kept to the
 * workspace, and to what the person asking may read: an admin removing
 * someone sees none of their issues on a private board the admin is not on.
 */

type Who = { workspaceId: string; subjectId: string; askerId: string };

function issuesHeld(db: Executor, { workspaceId, subjectId, askerId }: Who) {
  return db
    .select({
      id: issues.id,
      number: issues.number,
      title: issues.title,
      status: issues.status,
      boardKey: projects.key,
      boardName: projects.name,
    })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(
      and(
        eq(issues.workspaceId, workspaceId),
        eq(issues.assigneeId, subjectId),
        sql`${issues.status} not in ${closedStatusList}`,
        projectRowVisibleTo(askerId),
      ),
    )
    .orderBy(asc(issues.createdAt), asc(issues.id))
    .limit(HANDOVER_ITEMS_MAX);
}

function decisionsHeld(db: Executor, { workspaceId, subjectId, askerId }: Who) {
  return db
    .select({
      id: decisions.id,
      number: decisions.number,
      title: decisions.title,
      status: decisions.status,
      revisitOn: decisions.revisitOn,
    })
    .from(decisions)
    .where(
      and(
        eq(decisions.workspaceId, workspaceId),
        eq(decisions.ownerId, subjectId),
        isNotNull(decisions.revisitOn),
        // Replaced decisions are not looked at again; their replacement is.
        inArray(decisions.status, ['proposed', 'decided']),
        decisionVisibleTo(askerId),
      ),
    )
    .orderBy(asc(decisions.revisitOn), asc(decisions.number))
    .limit(HANDOVER_ITEMS_MAX);
}

/**
 * Meetings still to come (not called off), soonest first, each with its next
 * start; `organizerId` narrows them to one organiser's.
 */
export async function meetingsAhead(
  db: Executor,
  workspaceId: string,
  { organizerId, limit }: { organizerId?: string; limit: number },
) {
  const now = new Date();
  const rows = await db
    .select({
      id: meetings.id,
      title: meetings.title,
      startsAt: meetings.startsAt,
      durationMinutes: meetings.durationMinutes,
      timeZone: meetings.timeZone,
      repeatCount: meetings.repeatCount,
    })
    .from(meetings)
    .where(
      and(
        eq(meetings.workspaceId, workspaceId),
        isNull(meetings.canceledAt),
        gte(meetings.lastStartsAt, now),
        organizerId ? eq(meetings.organizerId, organizerId) : undefined,
      ),
    )
    .orderBy(asc(meetings.lastStartsAt), asc(meetings.id))
    .limit(HANDOVER_ITEMS_MAX);
  return rows
    .map((row) => withNext(row, now))
    .sort((a, b) => a.nextStartsAt.getTime() - b.nextStartsAt.getTime())
    .slice(0, limit)
    .map(({ id, title, nextStartsAt }) => ({ id, title, nextStartsAt }));
}

export async function holdingsOf(db: Executor, who: Who, mayWriteNote: boolean): Promise<Holdings> {
  const [held, owned, organised] = await Promise.all([
    issuesHeld(db, who),
    decisionsHeld(db, who),
    meetingsAhead(db, who.workspaceId, { organizerId: who.subjectId, limit: HANDOVER_ITEMS_MAX }),
  ]);
  return {
    issues: held.map(({ number, boardKey, ...issue }) => ({
      ...issue,
      key: `${boardKey}-${number}`,
    })),
    decisions: owned.map(({ number, revisitOn, ...decision }) => ({
      ...decision,
      key: decisionKey(number),
      revisitOn: revisitOn!,
    })),
    meetings: organised,
    mayWriteNote,
  };
}
