import {
  type AuditActor,
  resolutionSeats,
  resolutions,
  seatHolders,
  seats,
  type Tx,
} from '@robis/database';
import {
  can,
  closingInRange,
  type Locale,
  type ResolutionAnswer,
  type ResolutionRule,
  type ResolutionState,
  seatToday,
} from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { votingSeats } from '../motions/store.ts';
import {
  pastClosing,
  resolutionEvent,
  settleAtClose,
  settleIfDecided,
  tellAbout,
} from './settle.ts';
import { type ResolutionRow, resolutionIn, type Viewer } from './store.ts';

/**
 * Changes to written resolutions (organization mode), each inside the
 * caller's transaction. Proposing fixes the voting seats held at that
 * moment; each seat's holder today answers for it, or declares an
 * interest; the proposer or an admin withdraws it while it is open.
 * People act, never agents.
 */

type Actor = AuditActor & { id: string };
type Context = { workspaceId: string; viewer: Viewer; today: string; now: Date };

export type NewResolution = {
  text: string;
  note: string | null;
  rule: ResolutionRule;
  closesAt: Date;
};

const notAgents = () => ApiError.forbidden('People decide written resolutions, not agents');

/**
 * Propose a resolution to the voting seats held today, which are fixed on
 * it: by a holder of one (a member, never a guest) or an owner or admin.
 * Their holders, the proposer aside, are told.
 */
export async function proposeResolution(
  tx: Tx,
  actor: Actor,
  ctx: Context & { input: NewResolution },
): Promise<string> {
  const { workspaceId, viewer, input } = ctx;
  if (viewer.agent) throw notAgents();
  const held = await votingSeats(tx, workspaceId, ctx.today);
  const holds = held.some((seat) => seat.userId === viewer.id);
  if (!can(viewer.role, 'seat:manage') && !(holds && can(viewer.role, 'motion:take_part'))) {
    throw ApiError.forbidden(
      'Holders of voting seats, owners and admins propose written resolutions',
    );
  }
  if (held.length === 0) {
    throw ApiError.conflict('Nobody holds a voting seat to answer it', 'no_voting_seats');
  }
  if (!closingInRange(input.closesAt, ctx.now)) {
    throw ApiError.badRequest('Close it between an hour and 30 days from now', 'closing_time');
  }
  const [row] = await tx
    .insert(resolutions)
    .values({ workspaceId, ...input, proposedBy: viewer.id })
    .returning();
  await tx
    .insert(resolutionSeats)
    .values(held.map((seat) => ({ resolutionId: row!.id, workspaceId, seatId: seat.seatId })));
  await resolutionEvent(tx, actor, row!, {
    eventType: 'resolution.proposed',
    rule: input.rule,
    seats: held.length,
    closesAt: input.closesAt.toISOString(),
  });
  await tellAbout(tx, row!, { change: 'resolution_open', actorId: viewer.id, today: ctx.today });
  return row!.id;
}

/**
 * The resolution held for a change while it is open. One past its closing
 * time is settled first, and `late` says so: the caller refuses the change
 * once that has committed. The clock is read again once the row is held,
 * as the request may have waited on the lock, and `clock` carries it on.
 */
async function heldOpen(
  tx: Tx,
  ctx: Context & { resolutionId: string },
): Promise<{ row: ResolutionRow; late: boolean; clock: Pick<Context, 'now' | 'today'> }> {
  const row = await resolutionIn(tx, ctx.workspaceId, ctx.resolutionId, { lock: true });
  if (row.state !== 'open') {
    throw ApiError.conflict('This resolution is no longer open', 'not_open');
  }
  const now = new Date();
  const clock = { now, today: seatToday(now) };
  if (!pastClosing(row, clock.now)) return { row, late: false, clock };
  await settleAtClose(tx, row, clock.today);
  return { row, late: true, clock };
}

/**
 * The seat as fixed on the resolution, held by the viewer today, and not
 * declared by them. An interest is the person's own: one declared by an
 * earlier holder of the seat does not bind whoever holds it now.
 */
async function yourSeat(tx: Tx, row: ResolutionRow, ctx: Context & { seatId: string }) {
  const [seat] = await tx
    .select({
      seatId: resolutionSeats.seatId,
      name: seats.name,
      declared: resolutionSeats.declared,
      answeredBy: resolutionSeats.answeredBy,
    })
    .from(resolutionSeats)
    .innerJoin(seats, eq(seats.id, resolutionSeats.seatId))
    .where(
      and(
        eq(resolutionSeats.workspaceId, ctx.workspaceId),
        eq(resolutionSeats.resolutionId, row.id),
        eq(resolutionSeats.seatId, ctx.seatId),
      ),
    );
  if (!seat) {
    throw ApiError.badRequest('That seat is not one of this resolution’s', 'seat_not_fixed');
  }
  const holder = (await seatHolders(tx, ctx.workspaceId, ctx.today, [seat.seatId])).get(
    seat.seatId,
  );
  if (holder?.userId !== ctx.viewer.id) {
    throw ApiError.forbidden('Only whoever holds that seat today answers for it');
  }
  if (seat.declared && seat.answeredBy === ctx.viewer.id) {
    throw ApiError.conflict(
      'That seat declared an interest on this resolution, so it does not answer it',
      'declared_interest',
    );
  }
  return { seatId: seat.seatId, name: seat.name };
}

export type Answer =
  | { seatId: string; answer: ResolutionAnswer }
  | { seatId: string; declare: true; note?: string | null };

/** The seat's row after an answer, or after a declaration that clears any answer. */
function answerValues(given: Answer, userId: string) {
  const by = { answeredBy: userId, answeredAt: new Date() };
  // An answer clears an earlier holder's declaration, which was theirs alone.
  if ('answer' in given)
    return { answer: given.answer, declared: false, declaredNote: null, ...by };
  return { answer: null, declared: true, declaredNote: given.note ?? null, ...by };
}

/** What happened: settled late (refused), or the state it is in after the answer. */
export type Answered = { late: true } | { late: false; state: ResolutionState };

/**
 * Answer for a seat the viewer holds today, or change its answer, or
 * declare an interest for it instead (kept for good, clearing any answer).
 * Settles the resolution when its outcome is now clear.
 */
export async function answerResolution(
  tx: Tx,
  actor: Actor,
  ctx: Context & { resolutionId: string; given: Answer; locale: Locale },
): Promise<Answered> {
  if (ctx.viewer.agent) throw notAgents();
  const { row, late, clock } = await heldOpen(tx, ctx);
  if (late) return { late: true };
  const seat = await yourSeat(tx, row, { ...ctx, ...clock, seatId: ctx.given.seatId });
  await tx
    .update(resolutionSeats)
    .set(answerValues(ctx.given, ctx.viewer.id))
    .where(
      and(
        eq(resolutionSeats.workspaceId, ctx.workspaceId),
        eq(resolutionSeats.resolutionId, row.id),
        eq(resolutionSeats.seatId, seat.seatId),
      ),
    );
  const about = { seatId: seat.seatId, seat: seat.name };
  await resolutionEvent(
    tx,
    actor,
    row,
    'answer' in ctx.given
      ? { eventType: 'resolution.answered', ...about, answer: ctx.given.answer }
      : { eventType: 'resolution.interest_declared', ...about, withNote: Boolean(ctx.given.note) },
  );
  const state = await settleIfDecided(tx, actor, { ...ctx, ...clock, row });
  return { late: false, state };
}

/** Withdraw an open resolution: its proposer's, or an owner's or admin's. */
export async function withdrawResolution(
  tx: Tx,
  actor: Actor,
  ctx: Context & { resolutionId: string },
): Promise<{ late: boolean }> {
  if (ctx.viewer.agent) throw notAgents();
  const { row, late } = await heldOpen(tx, ctx);
  if (late) return { late };
  if (row.proposedBy !== ctx.viewer.id && !can(ctx.viewer.role, 'seat:manage')) {
    throw ApiError.forbidden('Only whoever proposed it, an owner or an admin withdraws it');
  }
  await tx
    .update(resolutions)
    .set({ state: 'withdrawn', closedAt: new Date() })
    .where(and(eq(resolutions.id, row.id), eq(resolutions.workspaceId, ctx.workspaceId)));
  await resolutionEvent(tx, actor, row, { eventType: 'resolution.withdrawn' });
  return { late: false };
}
