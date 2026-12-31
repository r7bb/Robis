import {
  type AuditActor,
  meetingPresence,
  meetingProxies,
  meetings,
  memberNow,
  recordAudit,
  type Tx,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { castByHolders, isUuid, type MotionVote, meetingOver, proxyDay } from '@robis/shared';
import { and, eq, gt, inArray, or, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { holdMembership } from '../service-hours/write.ts';
import { type Actor, assertOpen, assertPresent, type Context, seatActing } from './common.ts';
import { hasDeclared } from './interest.ts';
import { type MeetingTimes, meetingTimes, proxiesAllowedIn, seatsThatVoted } from './proxy-read.ts';
import { meetingIn, motionIn, type VotingSeat, votingSeats } from './store.ts';
import { recordVote } from './vote.ts';

/**
 * Proxies at a meeting, written (organization mode). While the workspace
 * allows them, the holder of a voting seat on the meeting's day appoints
 * one proxy for it at that meeting: another holder of a voting seat that
 * day, never themselves, a guest or an agent. The holder changes or
 * revokes it until the seat has voted on any of the meeting's motions.
 * The proxy votes for the seat only while its holder is not present, and
 * only once. The trail names the seat and the proxy, never the
 * instructions. Leaving, losing the seat or a deleted account ends the
 * proxies of meetings not yet started.
 */

const proxiesOff = () =>
  ApiError.conflict(
    'This workspace does not allow proxies. An owner or admin turns them on in the organization settings.',
    'proxies_off',
  );

const badProxy = () =>
  ApiError.badRequest(
    'Name someone who holds a voting seat on the meeting’s day as your proxy',
    'bad_proxy',
  );

const noProxy = () => ApiError.notFound('That seat has no proxy at this meeting');

const locked = () =>
  ApiError.conflict(
    'That seat has voted at this meeting, so its proxy stays as it is',
    'proxy_locked',
  );

const notYourProxy = () =>
  new ApiError(403, 'not_your_proxy', 'You do not hold that seat’s proxy at this meeting');

/** People appoint proxies and vote by them; an agent never does. */
function assertPerson(ctx: Context) {
  if (ctx.viewer.agent) throw ApiError.forbidden('People appoint proxies; an agent never does');
}

/** A proxy may still be named: proxies allowed, and the meeting not over. */
async function assertProxiesOpen(tx: Tx, workspaceId: string, times: MeetingTimes) {
  if (!(await proxiesAllowedIn(tx, workspaceId))) throw proxiesOff();
  if (meetingOver(times)) {
    throw ApiError.conflict('That meeting is over, so no proxy is named for it', 'meeting_over');
  }
}

/** The meeting, not called off, with when it runs. */
async function meetingFor(tx: Tx, workspaceId: string, meetingId: string) {
  const meeting = await meetingIn(tx, workspaceId, meetingId);
  assertOpen(meeting);
  return { meeting, times: await meetingTimes(tx, workspaceId, meeting.id) };
}

/** The voting seats held on the meeting's day, and which of the viewer's acts. */
async function seatOnDay(tx: Tx, ctx: Context, times: MeetingTimes, seatId?: string) {
  if (seatId !== undefined && !isUuid(seatId)) throw noProxy();
  const held = await votingSeats(tx, ctx.workspaceId, proxyDay(times.startsAt));
  return { held, seat: seatActing(held, ctx.viewer, seatId) };
}

/**
 * The person named: someone else who holds a voting seat on the meeting's
 * day (so never a guest, an agent or a stranger). Their membership row is
 * held until the appointment is made: leaving or being removed waits for
 * it, then ends it.
 */
async function namedProxy(
  tx: Tx,
  ctx: Context,
  held: readonly VotingSeat[],
  proxyUserId: string,
): Promise<{ id: string; username: string }> {
  if (proxyUserId === ctx.viewer.id) {
    throw ApiError.badRequest('Name someone else as your proxy', 'proxy_self');
  }
  if (!held.some((seat) => seat.userId === proxyUserId)) throw badProxy();
  const [person] = await tx
    .select({ id: users.id, username: users.username })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, ctx.workspaceId),
        eq(workspaceMembers.userId, proxyUserId),
        memberNow(),
      ),
    )
    .for('share', { of: workspaceMembers });
  if (!person) throw badProxy();
  return person;
}

/** The seat's proxy at the meeting, locked for a change or a vote, or null. */
async function proxyOf(
  tx: Tx,
  where: { workspaceId: string; meetingId: string; seatId: string },
  lock: 'update' | 'share',
) {
  const [row] = await tx
    .select({
      appointedBy: meetingProxies.appointedBy,
      proxyUserId: meetingProxies.proxyUserId,
    })
    .from(meetingProxies)
    .where(
      and(
        eq(meetingProxies.workspaceId, where.workspaceId),
        eq(meetingProxies.meetingId, where.meetingId),
        eq(meetingProxies.seatId, where.seatId),
      ),
    )
    .for(lock);
  return row ?? null;
}

/** A step in the meeting's trail: the seat and the proxy, never the instructions. */
function proxyEvent(
  tx: Tx,
  actor: AuditActor,
  step: {
    workspaceId: string;
    meetingId: string;
    title: string;
    eventType: string;
    seat: VotingSeat;
    proxy: { id: string; username: string } | null;
    withInstructions?: boolean;
  },
) {
  return recordAudit(tx, actor, {
    workspaceId: step.workspaceId,
    entityType: 'meeting',
    entityId: step.meetingId,
    eventType: step.eventType,
    payload: {
      title: step.title,
      seatId: step.seat.seatId,
      seat: step.seat.seatName,
      ...(step.proxy ? { proxyId: step.proxy.id } : {}),
      ...(step.withInstructions === undefined ? {} : { withInstructions: step.withInstructions }),
    },
    ...(step.proxy
      ? { personal: { subjectId: step.proxy.id, fields: { username: step.proxy.username } } }
      : {}),
  });
}

export type ProxyAsk = { proxyUserId: string; instructions?: string | null };

/**
 * Appoint a proxy for a voting seat the viewer holds on the meeting's
 * day. One per seat per meeting: a second is refused (change it instead).
 */
export async function appointProxy(
  tx: Tx,
  actor: Actor,
  ctx: Context & ProxyAsk & { meetingId: string; seatId?: string },
): Promise<string> {
  assertPerson(ctx);
  const { workspaceId } = ctx;
  const { meeting, times } = await meetingFor(tx, workspaceId, ctx.meetingId);
  await assertProxiesOpen(tx, workspaceId, times);
  const { held, seat } = await seatOnDay(tx, ctx, times, ctx.seatId);
  const proxy = await namedProxy(tx, ctx, held, ctx.proxyUserId);
  const instructions = ctx.instructions ?? null;
  const [made] = await tx
    .insert(meetingProxies)
    .values({
      workspaceId,
      meetingId: meeting.id,
      seatId: seat.seatId,
      appointedBy: ctx.viewer.id,
      proxyUserId: proxy.id,
      instructions,
    })
    .onConflictDoNothing()
    .returning({ seatId: meetingProxies.seatId });
  if (!made) {
    throw ApiError.conflict(
      'That seat already has a proxy at this meeting. Change it instead.',
      'proxy_exists',
    );
  }
  await proxyEvent(tx, actor, {
    workspaceId,
    meetingId: meeting.id,
    title: times.title,
    eventType: 'meeting.proxy_appointed',
    seat,
    proxy,
    withInstructions: instructions !== null,
  });
  return meeting.id;
}

/** Change the proxy for the viewer's seat, or their instructions, until the seat has voted here. */
export async function changeProxy(
  tx: Tx,
  actor: Actor,
  ctx: Context & ProxyAsk & { meetingId: string; seatId: string },
): Promise<string> {
  assertPerson(ctx);
  const { workspaceId } = ctx;
  const { meeting, times } = await meetingFor(tx, workspaceId, ctx.meetingId);
  await assertProxiesOpen(tx, workspaceId, times);
  const { held, seat } = await seatOnDay(tx, ctx, times, ctx.seatId);
  const where = { workspaceId, meetingId: meeting.id, seatId: seat.seatId };
  if (!(await proxyOf(tx, where, 'update'))) throw noProxy();
  if ((await seatsThatVoted(tx, workspaceId, meeting.id)).has(seat.seatId)) throw locked();
  const proxy = await namedProxy(tx, ctx, held, ctx.proxyUserId);
  const instructions = ctx.instructions ?? null;
  await tx
    .update(meetingProxies)
    .set({ proxyUserId: proxy.id, appointedBy: ctx.viewer.id, instructions, updatedAt: new Date() })
    .where(
      and(
        eq(meetingProxies.workspaceId, workspaceId),
        eq(meetingProxies.meetingId, meeting.id),
        eq(meetingProxies.seatId, seat.seatId),
      ),
    );
  await proxyEvent(tx, actor, {
    workspaceId,
    meetingId: meeting.id,
    title: times.title,
    eventType: 'meeting.proxy_changed',
    seat,
    proxy,
    withInstructions: instructions !== null,
  });
  return meeting.id;
}

/**
 * Revoke the proxy for the viewer's seat, until the seat has voted here:
 * allowed while proxies are turned off too, so none is left standing.
 */
export async function revokeProxy(
  tx: Tx,
  actor: Actor,
  ctx: Context & { meetingId: string; seatId: string },
): Promise<string> {
  assertPerson(ctx);
  const { workspaceId } = ctx;
  const meeting = await meetingIn(tx, workspaceId, ctx.meetingId);
  const times = await meetingTimes(tx, workspaceId, meeting.id);
  const { seat } = await seatOnDay(tx, ctx, times, ctx.seatId);
  const where = { workspaceId, meetingId: meeting.id, seatId: seat.seatId };
  const before = await proxyOf(tx, where, 'update');
  if (!before) throw noProxy();
  if ((await seatsThatVoted(tx, workspaceId, meeting.id)).has(seat.seatId)) throw locked();
  await tx
    .delete(meetingProxies)
    .where(
      and(
        eq(meetingProxies.workspaceId, workspaceId),
        eq(meetingProxies.meetingId, meeting.id),
        eq(meetingProxies.seatId, seat.seatId),
      ),
    );
  const [proxy] = await tx
    .select({ id: users.id, username: users.username })
    .from(users)
    .where(eq(users.id, before.proxyUserId));
  await proxyEvent(tx, actor, {
    workspaceId,
    meetingId: meeting.id,
    title: times.title,
    eventType: 'meeting.proxy_revoked',
    seat,
    proxy: proxy ?? null,
  });
  return meeting.id;
}

/** Whether someone is marked present at the meeting. */
async function isPresent(tx: Tx, workspaceId: string, meetingId: string, userId: string) {
  const [row] = await tx
    .select({ userId: meetingPresence.userId })
    .from(meetingPresence)
    .where(
      and(
        eq(meetingPresence.workspaceId, workspaceId),
        eq(meetingPresence.meetingId, meetingId),
        eq(meetingPresence.userId, userId),
      ),
    );
  return Boolean(row);
}

/**
 * Vote once for a seat whose proxy the viewer holds here, in a roll call
 * or a secret ballot, as a vote of that seat. Only while proxies are
 * allowed, the seat's holder today is the one who appointed and is not
 * present, and the proxy holds a voting seat today and is present. A seat
 * that declared an interest does not vote; the proxy's own seat's
 * declaration is theirs and does not stop it.
 */
export async function castByProxy(
  tx: Tx,
  actor: Actor,
  ctx: Context & { motionId: string; seatId: string; vote: MotionVote },
): Promise<string> {
  const { workspaceId, viewer } = ctx;
  if (viewer.agent) throw notYourProxy();
  const motion = await motionIn(tx, workspaceId, ctx.motionId, { lock: 'share' });
  const meeting = await meetingIn(tx, workspaceId, motion.meetingId);
  assertOpen(meeting);
  if (!(await proxiesAllowedIn(tx, workspaceId))) throw proxiesOff();
  if (motion.state !== 'voting' || !castByHolders(motion.method)) {
    throw ApiError.conflict('This motion is not taking votes', 'not_voting');
  }
  const proxy = await proxyOf(
    tx,
    { workspaceId, meetingId: meeting.id, seatId: ctx.seatId },
    'share',
  );
  if (!proxy || proxy.proxyUserId !== viewer.id) throw notYourProxy();
  const held = await votingSeats(tx, workspaceId, ctx.today);
  const seat = held.find((one) => one.seatId === ctx.seatId);
  if (!seat || seat.userId !== proxy.appointedBy) {
    throw ApiError.conflict(
      'That seat is held by someone else now, so this proxy no longer stands',
      'proxy_ended',
    );
  }
  if (!held.some((one) => one.userId === viewer.id)) throw notYourProxy();
  if (await hasDeclared(tx, workspaceId, motion.id, seat.seatId)) {
    throw ApiError.conflict(
      'That seat declared an interest on this motion, so it does not vote on it',
      'declared_interest',
    );
  }
  if (await isPresent(tx, workspaceId, meeting.id, proxy.appointedBy)) {
    throw ApiError.conflict('That seat’s holder is present and votes themselves', 'holder_present');
  }
  await assertPresent(tx, workspaceId, meeting.id, viewer.id);
  await recordVote(tx, actor, {
    workspaceId,
    motion,
    seat,
    userId: viewer.id,
    vote: ctx.vote,
    byProxy: true,
  });
  return motion.meetingId;
}

/** Meetings of the workspace that have not started yet. */
const notStarted = (tx: Tx, workspaceId: string) =>
  tx
    .select({ id: meetings.id })
    .from(meetings)
    .where(and(eq(meetings.workspaceId, workspaceId), gt(meetings.startsAt, sql`now()`)));

/**
 * End the proxies someone gave or holds here for meetings not yet
 * started: they are leaving, are being removed or are made a guest. Their
 * membership row is held first, as the other forgets take it, so an
 * appointment naming them that is under way finishes and is ended here.
 */
export async function forgetProxies(tx: Tx, workspaceId: string, userId: string) {
  await holdMembership(tx, workspaceId, userId, 'update');
  await tx
    .delete(meetingProxies)
    .where(
      and(
        eq(meetingProxies.workspaceId, workspaceId),
        or(eq(meetingProxies.appointedBy, userId), eq(meetingProxies.proxyUserId, userId)),
        inArray(meetingProxies.meetingId, notStarted(tx, workspaceId)),
      ),
    );
}

/** A deleted account's proxies go, everywhere: those they gave and those they held. */
export async function deleteProxiesOf(tx: Tx, userId: string) {
  await tx
    .delete(meetingProxies)
    .where(or(eq(meetingProxies.appointedBy, userId), eq(meetingProxies.proxyUserId, userId)));
}

/**
 * After a seat changes (a term started or ended, or whether it votes),
 * end the proxies of meetings not yet started that no longer stand on the
 * meeting's day: the one who appointed no longer holds the voting seat,
 * or the proxy no longer holds a voting seat of their own.
 */
export async function endStaleProxies(tx: Tx, workspaceId: string) {
  const ahead = await tx
    .select({
      meetingId: meetingProxies.meetingId,
      seatId: meetingProxies.seatId,
      appointedBy: meetingProxies.appointedBy,
      proxyUserId: meetingProxies.proxyUserId,
      startsAt: meetings.startsAt,
    })
    .from(meetingProxies)
    .innerJoin(
      meetings,
      and(eq(meetings.id, meetingProxies.meetingId), eq(meetings.workspaceId, workspaceId)),
    )
    .where(and(eq(meetingProxies.workspaceId, workspaceId), gt(meetings.startsAt, sql`now()`)));
  if (ahead.length === 0) return;
  const byDay = new Map<string, VotingSeat[]>();
  for (const day of new Set(ahead.map((row) => proxyDay(row.startsAt)))) {
    byDay.set(day, await votingSeats(tx, workspaceId, day));
  }
  const stale = ahead.filter((row) => {
    const held = byDay.get(proxyDay(row.startsAt)) ?? [];
    const holder = held.find((seat) => seat.seatId === row.seatId)?.userId ?? null;
    return holder !== row.appointedBy || !held.some((seat) => seat.userId === row.proxyUserId);
  });
  for (const row of stale) {
    await tx
      .delete(meetingProxies)
      .where(
        and(
          eq(meetingProxies.workspaceId, workspaceId),
          eq(meetingProxies.meetingId, row.meetingId),
          eq(meetingProxies.seatId, row.seatId),
        ),
      );
  }
}

/**
 * Allow proxies, or stop allowing them: an owner's or admin's, never an
 * agent's (the route checks both). Off takes back no vote already cast;
 * the proxies already named stay, and are used again once it is on.
 */
export async function setProxiesAllowed(
  tx: Tx,
  actor: AuditActor,
  { workspaceId, allow }: { workspaceId: string; allow: boolean },
) {
  const [before] = await tx
    .select({ allowProxies: workspaces.allowProxies })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .for('update');
  if (!before) throw ApiError.notFound('Workspace not found');
  if (before.allowProxies === allow) return allow;
  await tx
    .update(workspaces)
    .set({ allowProxies: allow, updatedAt: new Date() })
    .where(eq(workspaces.id, workspaceId));
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'workspace',
    entityId: workspaceId,
    eventType: 'workspace.proxies_set',
    payload: { allow },
  });
  return allow;
}
