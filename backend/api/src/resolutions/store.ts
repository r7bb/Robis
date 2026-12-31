import {
  decisions,
  type Executor,
  resolutionSeats,
  resolutions,
  seatHolders,
  seats,
  users,
} from '@robis/database';
import {
  can,
  decisionKey,
  isUuid,
  RESOLUTIONS_LISTED,
  type ResolutionAnswer,
  type Role,
  resolutionCounts,
} from '@robis/shared';
import { and, asc, desc, eq, inArray, ne } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { ApiError } from '../errors.ts';

/**
 * Written resolutions read for the API (organization mode): each with its
 * fixed voting seats, who holds each now, every answer and declaration by
 * seat and by who gave it (written consent is on the record, as a roll
 * call is), the count, and what the reader may do. Every query is held to
 * the workspace.
 */

/** Who is reading or acting. */
export type Viewer = { id: string; role: Role; agent: boolean };

export type ResolutionRow = typeof resolutions.$inferSelect;

const notFound = () => ApiError.notFound('Resolution not found');

/**
 * This workspace's resolution, or a 404 for any other; locked for update
 * when asked, so answers, a withdrawal and settling it take turns.
 */
export async function resolutionIn(
  db: Executor,
  workspaceId: string,
  resolutionId: string,
  { lock = false }: { lock?: boolean } = {},
): Promise<ResolutionRow> {
  if (!isUuid(resolutionId)) throw notFound();
  const query = db
    .select()
    .from(resolutions)
    .where(and(eq(resolutions.id, resolutionId), eq(resolutions.workspaceId, workspaceId)));
  const [row] = lock ? await query.for('update') : await query;
  if (!row) throw notFound();
  return row;
}

const answerer = alias(users, 'answerer');

/** The fixed seats of these resolutions, by seat name, with who answered for each. */
function fixedSeats(db: Executor, workspaceId: string, ids: readonly string[]) {
  if (ids.length === 0) return Promise.resolve([]);
  return db
    .select({
      resolutionId: resolutionSeats.resolutionId,
      seatId: resolutionSeats.seatId,
      seatName: seats.name,
      answer: resolutionSeats.answer,
      declared: resolutionSeats.declared,
      declaredNote: resolutionSeats.declaredNote,
      answeredBy: resolutionSeats.answeredBy,
      answeredByName: answerer.name,
      answeredAt: resolutionSeats.answeredAt,
    })
    .from(resolutionSeats)
    .innerJoin(seats, eq(seats.id, resolutionSeats.seatId))
    .leftJoin(answerer, eq(answerer.id, resolutionSeats.answeredBy))
    .where(
      and(
        eq(resolutionSeats.workspaceId, workspaceId),
        inArray(resolutionSeats.resolutionId, [...ids]),
      ),
    )
    .orderBy(asc(seats.name), asc(seats.id));
}

type FixedSeat = Awaited<ReturnType<typeof fixedSeats>>[number];

/** The keys of the decisions resolutions became. */
async function decisionKeys(db: Executor, workspaceId: string, ids: string[]) {
  if (ids.length === 0) return new Map<string, string>();
  const rows = await db
    .select({ id: decisions.id, number: decisions.number })
    .from(decisions)
    .where(and(eq(decisions.workspaceId, workspaceId), inArray(decisions.id, ids)));
  return new Map(rows.map((row) => [row.id, decisionKey(row.number)]));
}

const proposer = alias(users, 'proposer');

/** Every open resolution, soonest to close first, then the latest closed, up to the list's length. */
async function listedRows(db: Executor, workspaceId: string) {
  const columns = { row: resolutions, proposerName: proposer.name };
  const open = await db
    .select(columns)
    .from(resolutions)
    .leftJoin(proposer, eq(proposer.id, resolutions.proposedBy))
    .where(and(eq(resolutions.workspaceId, workspaceId), eq(resolutions.state, 'open')))
    .orderBy(asc(resolutions.closesAt), asc(resolutions.id))
    .limit(RESOLUTIONS_LISTED);
  const room = RESOLUTIONS_LISTED - open.length;
  const closed =
    room > 0
      ? await db
          .select(columns)
          .from(resolutions)
          .leftJoin(proposer, eq(proposer.id, resolutions.proposedBy))
          .where(and(eq(resolutions.workspaceId, workspaceId), ne(resolutions.state, 'open')))
          .orderBy(desc(resolutions.closedAt), desc(resolutions.id))
          .limit(room)
      : [];
  return [...open, ...closed];
}

type Listed = Awaited<ReturnType<typeof listedRows>>[number];

/** Who holds each of these seats today, for the open resolutions: whoever answers for it now. */
async function holdersNow(db: Executor, workspaceId: string, today: string, rows: FixedSeat[]) {
  const ids = [...new Set(rows.map((row) => row.seatId))];
  return seatHolders(db, workspaceId, today, ids);
}

function seatView(seat: FixedSeat, holder: { userId: string | null; name: string | null } | null) {
  return {
    seatId: seat.seatId,
    seatName: seat.seatName,
    holderId: holder?.userId ?? null,
    holderName: holder?.name ?? null,
    answer: seat.answer as ResolutionAnswer | null,
    declared: seat.declared,
    declaredNote: seat.declaredNote,
    answeredByName: seat.answeredByName,
    answeredById: seat.answeredBy,
    answeredAt: seat.answeredAt,
  };
}

type Built = {
  seatsBy: Map<string, FixedSeat[]>;
  holders: Awaited<ReturnType<typeof holdersNow>>;
  keys: Map<string, string>;
  viewer: Viewer;
};

function viewOf({ row, proposerName }: Listed, built: Built) {
  const fixed = built.seatsBy.get(row.id) ?? [];
  const open = row.state === 'open';
  const seatsShown = fixed.map((seat) =>
    seatView(seat, open ? (built.holders.get(seat.seatId) ?? null) : null),
  );
  const { viewer } = built;
  const key = row.decisionId ? built.keys.get(row.decisionId) : undefined;
  return {
    id: row.id,
    text: row.text,
    note: row.note,
    rule: row.rule,
    state: row.state,
    closesAt: row.closesAt,
    closedAt: row.closedAt,
    createdAt: row.createdAt,
    proposedBy: { id: row.proposedBy, name: proposerName },
    decision: row.decisionId && key ? { id: row.decisionId, key } : null,
    counts: resolutionCounts(row.rule, fixed),
    seats: seatsShown,
    yourSeats:
      open && !viewer.agent
        ? seatsShown.filter((seat) => seat.holderId === viewer.id).map((seat) => seat.seatId)
        : [],
    canWithdraw:
      open && !viewer.agent && (row.proposedBy === viewer.id || can(viewer.role, 'seat:manage')),
  };
}

export type ResolutionView = ReturnType<typeof viewOf>;

async function build(
  db: Executor,
  workspaceId: string,
  rows: Listed[],
  ctx: { viewer: Viewer; today: string },
): Promise<ResolutionView[]> {
  const fixed = await fixedSeats(
    db,
    workspaceId,
    rows.map(({ row }) => row.id),
  );
  const openIds = new Set(rows.filter(({ row }) => row.state === 'open').map(({ row }) => row.id));
  const [holders, keys] = await Promise.all([
    holdersNow(
      db,
      workspaceId,
      ctx.today,
      fixed.filter((seat) => openIds.has(seat.resolutionId)),
    ),
    decisionKeys(
      db,
      workspaceId,
      rows.flatMap(({ row }) => (row.decisionId ? [row.decisionId] : [])),
    ),
  ]);
  const seatsBy = new Map<string, FixedSeat[]>();
  for (const seat of fixed) {
    seatsBy.set(seat.resolutionId, [...(seatsBy.get(seat.resolutionId) ?? []), seat]);
  }
  return rows.map((listed) => viewOf(listed, { seatsBy, holders, keys, viewer: ctx.viewer }));
}

/** The workspace's resolutions as the reader sees them on `today`. */
export async function resolutionsList(
  db: Executor,
  workspaceId: string,
  ctx: { viewer: Viewer; today: string },
): Promise<ResolutionView[]> {
  return build(db, workspaceId, await listedRows(db, workspaceId), ctx);
}

/** One resolution as the reader sees it, or a 404. */
export async function resolutionView(
  db: Executor,
  workspaceId: string,
  resolutionId: string,
  ctx: { viewer: Viewer; today: string },
): Promise<ResolutionView> {
  if (!isUuid(resolutionId)) throw notFound();
  const rows = await db
    .select({ row: resolutions, proposerName: proposer.name })
    .from(resolutions)
    .leftJoin(proposer, eq(proposer.id, resolutions.proposedBy))
    .where(and(eq(resolutions.id, resolutionId), eq(resolutions.workspaceId, workspaceId)));
  if (rows.length === 0) throw notFound();
  const [view] = await build(db, workspaceId, rows, ctx);
  return view!;
}
