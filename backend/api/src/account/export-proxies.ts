import {
  type Executor,
  meetingProxies,
  meetings,
  memberNow,
  seats,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { and, asc, eq, or } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

/** More than any one person gives or holds; a bound all the same. */
const ROWS_MAX = 2_000;

const appointer = alias(users, 'appointer');
const proxyPerson = alias(users, 'proxy_person');

/**
 * The proxies at meetings you gave or hold, in your own copy, only in
 * workspaces you are in today: the workspace, the meeting and when it
 * starts, the seat, who appointed and who is proxy, by name. The
 * instructions only where you gave them: what someone asked of you as
 * their proxy is theirs, and the workspace keeps it.
 */
export async function proxiesOf(db: Executor, userId: string) {
  const rows = await db
    .select({
      workspace: workspaces.name,
      meeting: meetings.title,
      startsAt: meetings.startsAt,
      seat: seats.name,
      appointedById: meetingProxies.appointedBy,
      appointedBy: appointer.name,
      proxy: proxyPerson.name,
      instructions: meetingProxies.instructions,
    })
    .from(meetingProxies)
    .innerJoin(workspaces, eq(workspaces.id, meetingProxies.workspaceId))
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, meetingProxies.workspaceId),
        eq(workspaceMembers.userId, userId),
        memberNow(),
      ),
    )
    .innerJoin(
      meetings,
      and(
        eq(meetings.id, meetingProxies.meetingId),
        eq(meetings.workspaceId, meetingProxies.workspaceId),
      ),
    )
    .innerJoin(
      seats,
      and(eq(seats.id, meetingProxies.seatId), eq(seats.workspaceId, meetingProxies.workspaceId)),
    )
    .innerJoin(appointer, eq(appointer.id, meetingProxies.appointedBy))
    .innerJoin(proxyPerson, eq(proxyPerson.id, meetingProxies.proxyUserId))
    .where(or(eq(meetingProxies.appointedBy, userId), eq(meetingProxies.proxyUserId, userId)))
    .orderBy(asc(workspaces.name), asc(meetings.startsAt), asc(seats.name))
    .limit(ROWS_MAX);
  return rows.map(({ appointedById, instructions, ...row }) => {
    const gave = appointedById === userId;
    return {
      ...row,
      role: gave ? ('gave' as const) : ('hold' as const),
      instructions: gave ? instructions : null,
    };
  });
}
