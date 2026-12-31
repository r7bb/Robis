import { boardVisibleTo, type Executor, issues, meetings, projects, users } from '@robis/database';
import {
  type ArisingState,
  arisingCounts,
  arisingState,
  type FollowUp,
  followUpsIn,
  type IssueStatus,
} from '@robis/shared';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { earlierMeetings } from './agenda-previous.ts';

/**
 * Actions from the last meeting: the follow-ups in the notes of the
 * meeting before (the latest earlier one whose notes hold any, one of the
 * same title first, as Copy the last agenda looks), each with how the
 * issue it became stands now. Every meeting of a workspace is read by
 * everyone in it, and so are its notes, but an issue keeps its board's
 * access: one on a private board the reader is not on says only that it
 * is hidden.
 */

/** How many earlier meetings to read at a time while looking for follow-ups. */
const PAGE = 20;

/** Notes that may hold a follow-up: a checklist box, or a TODO, Action or Follow-up line. */
const MAY_HOLD = String.raw`\[[ xX]\]|todo|action|follow`;

const MINUTE_MS = 60_000;

/** The meeting before, with its follow-ups; null when no earlier meeting has any. */
async function sourceMeeting(db: Executor, workspaceId: string, meetingId: string) {
  const earlier = await earlierMeetings(db, workspaceId, meetingId);
  if (!earlier) return null;
  for (let offset = 0; ; offset += PAGE) {
    const page = await db
      .select({
        id: meetings.id,
        title: meetings.title,
        startsAt: meetings.startsAt,
        durationMinutes: meetings.durationMinutes,
        notes: meetings.notes,
      })
      .from(meetings)
      .where(and(earlier.where, sql`${meetings.notes} ~* ${MAY_HOLD}`))
      .orderBy(...earlier.order, meetings.id)
      .limit(PAGE)
      .offset(offset);
    for (const source of page) {
      const followUps = followUpsIn(source.notes);
      if (followUps.length > 0) return { source, followUps };
    }
    if (page.length < PAGE) return null;
  }
}

type IssueRow = {
  key: string;
  id: string;
  title: string;
  status: IssueStatus;
  completedAt: Date | null;
  assigneeName: string | null;
  visible: boolean;
};

/** The workspace's issues with these keys, each saying whether the reader may see it. */
async function issuesByKey(
  db: Executor,
  workspaceId: string,
  keys: readonly string[],
  viewerId: string,
): Promise<Map<string, IssueRow>> {
  if (keys.length === 0) return new Map();
  const key = sql<string>`upper(${projects.key}) || '-' || ${issues.number}`;
  const rows = await db
    .select({
      key,
      id: issues.id,
      title: issues.title,
      status: issues.status,
      completedAt: issues.completedAt,
      assigneeName: users.name,
      visible: sql<boolean>`${boardVisibleTo(viewerId, issues.projectId)}`,
    })
    .from(issues)
    .innerJoin(
      projects,
      and(eq(projects.id, issues.projectId), eq(projects.workspaceId, issues.workspaceId)),
    )
    .leftJoin(users, eq(users.id, issues.assigneeId))
    .where(and(eq(issues.workspaceId, workspaceId), inArray(key, [...keys])));
  return new Map(rows.map((row) => [row.key, row]));
}

/** A follow-up's issue as the reader may see it. */
function issueOf(key: string, row: IssueRow | undefined, endedAt: Date) {
  if (!row) return { state: 'missing' as const, key };
  if (!row.visible) return { state: 'hidden' as const };
  const state: ArisingState = arisingState(row.status);
  return {
    state,
    id: row.id,
    key,
    title: row.title,
    assignee: row.assigneeName === null ? null : { name: row.assigneeName },
    finishedSince: state === 'done' && row.completedAt !== null && row.completedAt > endedAt,
  };
}

/** The actions from the meeting before `meetingId`, as `viewerId` may read them. */
export async function actionsArising(
  db: Executor,
  workspaceId: string,
  meetingId: string,
  viewerId: string,
) {
  const found = await sourceMeeting(db, workspaceId, meetingId);
  if (!found) return { previous: null, actions: [], counts: { open: 0, done: 0 } };
  const { source, followUps } = found;
  const keys = [...new Set(followUps.flatMap((followUp) => followUp.key ?? []))];
  const byKey = await issuesByKey(db, workspaceId, keys, viewerId);
  const endedAt = new Date(source.startsAt.getTime() + source.durationMinutes * MINUTE_MS);
  const actions = followUps.map((followUp: FollowUp) => ({
    line: followUp.line,
    text: followUp.text,
    doneInNotes: followUp.done,
    issue: followUp.key ? issueOf(followUp.key, byKey.get(followUp.key), endedAt) : null,
  }));
  return {
    previous: { id: source.id, title: source.title, startsAt: source.startsAt.toISOString() },
    actions,
    counts: arisingCounts(actions),
  };
}
