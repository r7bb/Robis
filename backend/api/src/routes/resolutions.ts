import { type Database, publishEvent, users } from '@robis/database';
import {
  can,
  contracts,
  isLocale,
  MY_RESOLUTION_READS_PER_MINUTE,
  RESOLUTION_WRITES_PER_MINUTE,
  seatToday,
} from '@robis/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { votingSeats } from '../motions/store.ts';
import { requireSeats } from '../organization/store.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
  requirePicture,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { myWaitingResolutions } from '../resolutions/mine.ts';
import { settleDue } from '../resolutions/settle.ts';
import { resolutionsList, resolutionView, type Viewer } from '../resolutions/store.ts';
import { answerResolution, proposeResolution, withdrawResolution } from '../resolutions/write.ts';

/**
 * Written resolutions (organization mode). Everyone in the workspace reads
 * them (`meeting:read`, as the meetings and their motions); proposing
 * needs a voting seat held today, or an owner's or admin's role, which the
 * write checks; answering needs a member's `motion:take_part` (never a
 * guest's or an agent's) and the seat, held today. Where organization mode
 * is off, nothing here is there (404), as for a stranger. Reads settle any
 * resolution whose closing time has passed; each write tells open pages,
 * with no actor, to read them again.
 */
type Guards = preHandlerHookHandler[];

function viewerOf(request: FastifyRequest): Viewer {
  const user = currentUser(request);
  return { id: user.id, role: currentMembership(request).role, agent: user.kind === 'agent' };
}

function contextOf(request: FastifyRequest) {
  return {
    actor: { ...auditActor(request), id: currentUser(request).id },
    ctx: {
      workspaceId: currentMembership(request).workspaceId,
      viewer: viewerOf(request),
      today: seatToday(),
      now: new Date(),
    },
  };
}

/** Open pages read the resolutions again: no ids, no actor. */
const told = (db: Database, workspaceId: string) =>
  publishEvent(db, { type: 'resolutions.changed', workspaceId, actorId: null });

/** Settle what is due, telling open pages when anything was; minutes drafts do too. */
export async function settleDueResolutions(db: Database, workspaceId: string) {
  const now = new Date();
  if ((await settleDue(db, workspaceId, seatToday(now), now)) > 0) await told(db, workspaceId);
}

/** The asker's language, for the line a decision made from a resolution carries. */
async function localeOf(db: Database, userId: string) {
  const [row] = await db.select({ locale: users.locale }).from(users).where(eq(users.id, userId));
  return isLocale(row?.locale) ? row.locale : 'en';
}

/** One resolution as the asker now sees it. */
const viewFor = (db: Database, request: FastifyRequest, resolutionId: string) =>
  resolutionView(db, currentMembership(request).workspaceId, resolutionId, {
    viewer: viewerOf(request),
    today: seatToday(),
  });

const closedLate = () => ApiError.conflict('This resolution closed at its closing time', 'closed');

/** Your day's list, across workspaces: no workspace in the path. */
function mineRoute(app: FastifyInstance, db: Database) {
  const limited = rateLimit({
    name: 'my-resolutions',
    limit: MY_RESOLUTION_READS_PER_MINUTE,
    windowMs: 60_000,
  });
  serve(
    app,
    contracts['resolutions.mine'],
    { preHandler: [requireAuth, requirePicture, limited] },
    async (request) => {
      const user = currentUser(request);
      if (user.kind === 'agent') return { resolutions: [] };
      const now = new Date();
      return { resolutions: await myWaitingResolutions(db, user, { today: seatToday(now), now }) };
    },
  );
}

function readRoutes(app: FastifyInstance, db: Database, reading: Guards) {
  serve(app, contracts['resolutions.list'], { preHandler: reading }, async (request) => {
    const { workspaceId, role } = currentMembership(request);
    await settleDueResolutions(db, workspaceId);
    const viewer = viewerOf(request);
    const today = seatToday();
    const [list, held] = await Promise.all([
      resolutionsList(db, workspaceId, { viewer, today }),
      votingSeats(db, workspaceId, today),
    ]);
    const holds = held.some((seat) => seat.userId === viewer.id);
    const mayPropose = can(role, 'seat:manage') || (holds && can(role, 'motion:take_part'));
    return { resolutions: list, canPropose: !viewer.agent && mayPropose };
  });

  serve(
    app,
    contracts['resolutions.get'],
    { preHandler: reading },
    async (request, { params: { resolutionId } }) => {
      await settleDueResolutions(db, currentMembership(request).workspaceId);
      return { resolution: await viewFor(db, request, resolutionId) };
    },
  );
}

function createRoute(app: FastifyInstance, db: Database, guards: Guards) {
  serve(app, contracts['resolutions.create'], { preHandler: guards }, async (request, { body }) => {
    const { actor, ctx } = contextOf(request);
    const input = {
      text: body.text,
      note: body.note ?? null,
      rule: body.rule,
      closesAt: body.closesAt,
    };
    const id = await db.transaction((tx) => proposeResolution(tx, actor, { ...ctx, input }));
    await told(db, ctx.workspaceId);
    return { resolution: await viewFor(db, request, id) };
  });
}

function writeRoutes(
  app: FastifyInstance,
  db: Database,
  guards: { proposing: Guards; answering: Guards },
) {
  createRoute(app, db, guards.proposing);
  serve(
    app,
    contracts['resolutions.answer'],
    { preHandler: guards.answering },
    async (request, { params: { resolutionId }, body }) => {
      const { actor, ctx } = contextOf(request);
      const locale = await localeOf(db, actor.id);
      const done = await db.transaction((tx) =>
        answerResolution(tx, actor, { ...ctx, resolutionId, given: body, locale }),
      );
      await told(db, ctx.workspaceId);
      if (done.late) throw closedLate();
      return { resolution: await viewFor(db, request, resolutionId) };
    },
  );

  serve(
    app,
    contracts['resolutions.withdraw'],
    { preHandler: guards.proposing },
    async (request, { params: { resolutionId } }) => {
      const { actor, ctx } = contextOf(request);
      const done = await db.transaction((tx) =>
        withdrawResolution(tx, actor, { ...ctx, resolutionId }),
      );
      await told(db, ctx.workspaceId);
      if (done.late) throw closedLate();
      return { resolution: await viewFor(db, request, resolutionId) };
    },
  );
}

export async function resolutionRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({
    name: 'resolutions',
    limit: RESOLUTION_WRITES_PER_MINUTE,
    windowMs: 60_000,
  });
  const offered = requireSeats(db);
  const reading = [requireAuth, requireMembership(db, 'meeting:read'), offered];
  mineRoute(app, db);
  readRoutes(app, db, reading);
  writeRoutes(app, db, {
    proposing: [...reading, limited],
    answering: [requireAuth, requireMembership(db, 'motion:take_part'), offered, limited],
  });
}
