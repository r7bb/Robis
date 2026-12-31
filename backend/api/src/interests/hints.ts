import {
  type Executor,
  meetingAgendaItems,
  memberInterests,
  memberNow,
  users,
  workspaceMembers,
} from '@robis/database';
import {
  type InterestHintEntry,
  type InterestHintText,
  type InterestWatch,
  interestHints,
} from '@robis/shared';
import { and, asc, eq, isNotNull } from 'drizzle-orm';
import { visiblePapers } from '../meetings/papers.ts';
import { onRoster } from '../organization/roster.ts';
import { seatsOfferedIn } from '../organization/store.ts';

/**
 * Interest hints (organization mode): where a meeting's words mention a
 * name a member watches for in their own register of interests. Only ever
 * for that member, while they are on the roster today (a member and up, a
 * person, not an observer): never a guest, an observer or an agent, and
 * never from another workspace's entries. A reminder, never a block.
 */

export type HintViewer = { id: string; agent: boolean };

/** The viewer's own names to watch for in this workspace, oldest entry first. */
export async function watchListOf(
  db: Executor,
  workspaceId: string,
  viewer: HintViewer,
): Promise<InterestWatch[]> {
  if (viewer.agent) return [];
  return db
    .select({ id: memberInterests.id, watchFor: memberInterests.watchFor })
    .from(memberInterests)
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, memberInterests.workspaceId),
        eq(workspaceMembers.userId, memberInterests.userId),
      ),
    )
    .innerJoin(users, eq(users.id, memberInterests.userId))
    .where(
      and(
        eq(memberInterests.workspaceId, workspaceId),
        eq(memberInterests.userId, viewer.id),
        isNotNull(memberInterests.watchFor),
        onRoster(workspaceId),
        memberNow(),
      ),
    )
    .orderBy(asc(memberInterests.createdAt), asc(memberInterests.id));
}

/** The names each motion's words mention, by motion id. */
export function motionHints(
  watch: readonly InterestWatch[],
  motions: readonly { id: string; text: string }[],
): Map<string, InterestHintEntry[]> {
  const texts = motions.map(({ id, text }) => ({ kind: 'motion', id, text }));
  return new Map(interestHints(watch, texts).map((hint) => [hint.id, hint.entries]));
}

type MeetingHintKind = 'agenda_item' | 'paper';

/** The agenda items' titles and notes, and the titles of the papers the viewer may open. */
async function meetingTexts(
  db: Executor,
  workspaceId: string,
  meetingId: string,
  viewerId: string,
) {
  const [items, papers] = await Promise.all([
    db
      .select({
        id: meetingAgendaItems.id,
        title: meetingAgendaItems.title,
        notes: meetingAgendaItems.notes,
      })
      .from(meetingAgendaItems)
      .where(
        and(
          eq(meetingAgendaItems.workspaceId, workspaceId),
          eq(meetingAgendaItems.meetingId, meetingId),
        ),
      )
      .orderBy(asc(meetingAgendaItems.position)),
    visiblePapers(db, workspaceId, meetingId, viewerId),
  ]);
  const texts: InterestHintText<MeetingHintKind>[] = [
    ...items.flatMap(({ id, title, notes }) => [
      { kind: 'agenda_item' as const, id, text: title },
      ...(notes ? [{ kind: 'agenda_item' as const, id, text: notes }] : []),
    ]),
    ...papers.map(({ documentId, title }) => ({
      kind: 'paper' as const,
      id: documentId,
      text: title,
    })),
  ];
  const titles = new Map([
    ...items.map(({ id, title }) => [`agenda_item:${id}`, title] as const),
    ...papers.map(({ documentId, title }) => [`paper:${documentId}`, title] as const),
  ]);
  return { texts, titles };
}

/**
 * The agenda items and papers of a meeting that mention a name the
 * viewer watches for, in agenda order then paper order. None where
 * organization mode is off.
 */
export async function meetingHints(
  db: Executor,
  workspaceId: string,
  meetingId: string,
  viewer: HintViewer,
) {
  if (!(await seatsOfferedIn(db, workspaceId))) return [];
  const watch = await watchListOf(db, workspaceId, viewer);
  if (watch.length === 0) return [];
  const { texts, titles } = await meetingTexts(db, workspaceId, meetingId, viewer.id);
  return interestHints(watch, texts).map((hint) => ({
    ...hint,
    title: titles.get(`${hint.kind}:${hint.id}`) ?? '',
  }));
}
