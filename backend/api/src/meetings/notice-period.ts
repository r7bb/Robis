import {
  type AuditActor,
  type Executor,
  meetings,
  recordAudit,
  type Tx,
  workspaces,
} from '@robis/database';
import { noticeDaysInEffect, noticeShort, type ShortNotice } from '@robis/shared';
import { eq } from 'drizzle-orm';
import { ApiError } from '../errors.ts';

/**
 * A meeting's notice period (organization mode): the days of notice a
 * workspace's rules ask for, set by an owner or admin, and whether a
 * meeting was called with fewer. Robis records and warns; it never stops
 * a meeting. The rules are in `shared/contracts/src/meeting-notice-period.ts`.
 */

/** The columns a read selects to say whether a meeting had short notice; with `workspaces` joined. */
export const noticeColumns = {
  noticeGivenAt: meetings.noticeGivenAt,
  noticeTimeZone: meetings.timeZone,
  organizationMode: workspaces.organizationMode,
  meetingNoticeDays: workspaces.meetingNoticeDays,
};

type NoticeRow = {
  noticeGivenAt: Date;
  noticeTimeZone: string;
  startsAt: Date;
  organizationMode: boolean;
  meetingNoticeDays: number | null;
};

/** Whether the meeting read with `noticeColumns` was called at short notice. */
export function shortNoticeOf(row: NoticeRow): ShortNotice | null {
  return noticeShort({
    noticeGivenAt: row.noticeGivenAt,
    startsAt: row.startsAt,
    noticeDays: noticeDaysInEffect(row),
    timeZone: row.noticeTimeZone,
  });
}

/** A new start is new notice: what an edit sets so the notice period counts from now. */
export function noticeOnMove(before: Date, after: Date): { noticeGivenAt?: Date } {
  return before.getTime() === after.getTime() ? {} : { noticeGivenAt: new Date() };
}

/** The days of notice in effect in a workspace: null outside organization mode or with none set. */
export async function noticeDaysIn(db: Executor, workspaceId: string): Promise<number | null> {
  const [row] = await db
    .select({
      organizationMode: workspaces.organizationMode,
      meetingNoticeDays: workspaces.meetingNoticeDays,
    })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  return row ? noticeDaysInEffect(row) : null;
}

/**
 * Set the days of notice a meeting asks for, or none (null), recorded in
 * the trail when it changes. The caller checks who may.
 */
export async function setMeetingNoticeDays(
  tx: Tx,
  actor: AuditActor,
  { workspaceId, days }: { workspaceId: string; days: number | null },
): Promise<number | null> {
  const [before] = await tx
    .select({ days: workspaces.meetingNoticeDays })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .for('update');
  if (!before) throw ApiError.notFound('Workspace not found');
  if (before.days === days) return days;
  await tx
    .update(workspaces)
    .set({ meetingNoticeDays: days, updatedAt: new Date() })
    .where(eq(workspaces.id, workspaceId));
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'workspace',
    entityId: workspaceId,
    eventType: 'workspace.meeting_notice_set',
    payload: { days },
  });
  return days;
}
