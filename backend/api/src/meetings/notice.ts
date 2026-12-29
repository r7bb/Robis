import { type AuditActor, meetings, recordAudit, type Tx } from '@robis/database';
import { and, eq } from 'drizzle-orm';

/**
 * A published notice's words are the ones its organiser chose to make
 * public: when a meeting's title or agenda changes, its notice comes down
 * in the same transaction, so changed words never reach the public record
 * without a fresh decision to publish them. A new time alone keeps it up,
 * since the people it was for need the new time most of all.
 */

type Words = { title: string; agenda: string | null };

/** The notice's state and words as they stand, locked until the edit is in. */
export async function noticeBeforeEdit(tx: Tx, workspaceId: string, meetingId: string) {
  const [held] = await tx
    .select({
      title: meetings.title,
      agenda: meetings.agenda,
      noticePublishedAt: meetings.noticePublishedAt,
    })
    .from(meetings)
    .where(and(eq(meetings.id, meetingId), eq(meetings.workspaceId, workspaceId)))
    .for('update');
  return held ?? null;
}

/** Take the notice down if the words changed under it; whether it did. */
export async function withdrawIfReworded(
  tx: Tx,
  actor: AuditActor,
  change: {
    workspaceId: string;
    meetingId: string;
    before: (Words & { noticePublishedAt: Date | null }) | null;
    after: Words;
  },
): Promise<boolean> {
  const { workspaceId, meetingId, before, after } = change;
  if (!before?.noticePublishedAt) return false;
  if (before.title === after.title && before.agenda === after.agenda) return false;
  await tx
    .update(meetings)
    .set({ noticePublishedAt: null })
    .where(and(eq(meetings.id, meetingId), eq(meetings.workspaceId, workspaceId)));
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'meeting',
    entityId: meetingId,
    eventType: 'meeting.notice_withdrawn',
    payload: { title: after.title, reason: 'edited' },
  });
  return true;
}
