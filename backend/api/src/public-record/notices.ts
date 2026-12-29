import { type Executor, meetings, type Tx } from '@robis/database';
import { occurrences, PUBLIC_RECORD_LISTED, type Repeating } from '@robis/shared';
import { and, asc, eq, isNotNull, sql } from 'drizzle-orm';

/**
 * Upcoming meetings on the public record: the notices their organisers
 * published, and nothing else of any meeting. Read here: the title, the
 * start and its zone, the length, the agenda as written and whether there
 * is a join link (worked out in the database, so the link itself never
 * leaves it). Never read: the link, who organises or is invited, who
 * answered, notes, motions in progress, or any meeting not published.
 *
 * A notice shows until its meeting ends; a cancelled one shows as
 * cancelled until it would have started, then drops. A weekly meeting
 * shows at its next occurrence still to come.
 */

type NoticeRow = Repeating & {
  title: string;
  agenda: string | null;
  canceledAt: Date | null;
  online: boolean;
};

/** The start the page shows, or null once the notice has had its day. */
function shownStart(row: NoticeRow, now: Date): Date | null {
  const all = occurrences(row);
  if (row.canceledAt) {
    const canceledAt = row.canceledAt.getTime();
    const next = all.find((start) => start.getTime() >= canceledAt);
    return next && next.getTime() > now.getTime() ? next : null;
  }
  const length = row.durationMinutes * 60_000;
  return all.find((start) => start.getTime() + length > now.getTime()) ?? null;
}

/** The published notices of this workspace's meetings still to come or under way, soonest first. */
export async function publicNotices(db: Executor, workspaceId: string, now = new Date()) {
  const at = sql`${now.toISOString()}::timestamptz`;
  const rows: NoticeRow[] = await db
    .select({
      title: meetings.title,
      agenda: meetings.agenda,
      startsAt: meetings.startsAt,
      durationMinutes: meetings.durationMinutes,
      timeZone: meetings.timeZone,
      repeatCount: meetings.repeatCount,
      canceledAt: meetings.canceledAt,
      online: sql<boolean>`${meetings.joinUrl} is not null`,
    })
    .from(meetings)
    .where(
      and(
        eq(meetings.workspaceId, workspaceId),
        isNotNull(meetings.noticePublishedAt),
        // Its last occurrence not yet over: the exact rule is `shownStart`.
        sql`${meetings.lastStartsAt} + make_interval(mins => ${meetings.durationMinutes}) > ${at}`,
      ),
    )
    .orderBy(asc(meetings.lastStartsAt), asc(meetings.id))
    .limit(PUBLIC_RECORD_LISTED);
  return rows
    .flatMap((row) => {
      const startsAt = shownStart(row, now);
      if (!startsAt) return [];
      return [
        {
          title: row.title,
          startsAt,
          durationMinutes: row.durationMinutes,
          timeZone: row.timeZone,
          online: row.online,
          agenda: row.agenda,
          canceled: row.canceledAt !== null,
        },
      ];
    })
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

/**
 * Take every notice of this workspace down, in the caller's transaction:
 * when the public record is turned off, so turning it on again publishes
 * no notice nobody chose afresh. How many, for the switch's audit event.
 */
export async function withdrawAllNotices(tx: Tx, workspaceId: string): Promise<number> {
  const withdrawn = await tx
    .update(meetings)
    .set({ noticePublishedAt: null, updatedAt: new Date() })
    .where(and(eq(meetings.workspaceId, workspaceId), isNotNull(meetings.noticePublishedAt)))
    .returning({ id: meetings.id });
  return withdrawn.length;
}
