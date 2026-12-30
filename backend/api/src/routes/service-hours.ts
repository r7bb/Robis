import { type Database, publishEvent, type Tx } from '@robis/database';
import { can, contracts, quartersOfHours, seatToday } from '@robis/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { requireSeats } from '../organization/store.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { setServiceHoursGoal } from '../service-hours/goal.ts';
import { oneEntry, serviceRecord } from '../service-hours/store.ts';
import { decideEntry, logEntry, undoDecision, withdrawEntry } from '../service-hours/write.ts';

/** Service hours changes one person makes in a minute: enough to clear a term's queue at a sitting. */
const WRITES_PER_MINUTE = 120;

/** Reads of the record one person makes in a minute: far more than open pages refresh. */
const READS_PER_MINUTE = 120;

/**
 * The service hours record (organization mode). Every route needs
 * `reimbursement:file`: members and up, never a guest or an agent. A
 * stranger finds no workspace (404); where seats are not offered, nor are
 * these (`requireSeats`, 404). Each member logs and withdraws their own
 * hours and reads only those; the owners and admins (`seat:manage`, the
 * attendance record's keepers) read everyone's and approve, decline or
 * undo the decision on anyone else's, and are refused (403) their own.
 * Every reader reads the service hours goal; only the keepers set it.
 */
export async function serviceHoursRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({ name: 'service-hours', limit: WRITES_PER_MINUTE, windowMs: 60_000 });
  const readLimited = rateLimit({
    name: 'service-hours-read',
    limit: READS_PER_MINUTE,
    windowMs: 60_000,
  });
  const member = [requireAuth, requireMembership(db, 'reimbursement:file'), requireSeats(db)];
  const reading = [...member, readLimited];
  const writing = [...member, limited];

  /** Whether the reader keeps the record: an owner or admin, never an agent. */
  function keeps(request: FastifyRequest) {
    const { role } = currentMembership(request);
    return can(role, 'seat:manage') && currentUser(request).kind !== 'agent';
  }

  const actorOf = (request: FastifyRequest) => ({
    ...auditActor(request),
    id: currentUser(request).id,
  });

  /** The keeper acting, or a 403 for anyone else. */
  function keeper(request: FastifyRequest) {
    if (!keeps(request)) {
      throw ApiError.forbidden('Only an owner or admin may decide on service hours');
    }
    return actorOf(request);
  }

  /** Tell open pages, with no actor and no ids, to read the record again. */
  const tell = (request: FastifyRequest) =>
    publishEvent(db, {
      type: 'service_hours.changed',
      workspaceId: currentMembership(request).workspaceId,
      actorId: null,
    });

  /** Run a write, tell open pages, and answer with the entry as it now stands. */
  async function decided(request: FastifyRequest, run: (tx: Tx) => Promise<{ id: string }>) {
    const { workspaceId } = currentMembership(request);
    const after = await db.transaction(run);
    await tell(request);
    return { entry: await oneEntry(db, workspaceId, after.id) };
  }

  serve(
    app,
    contracts['serviceHours.record'],
    { preHandler: reading },
    async (request, { query }) => {
      const { workspaceId } = currentMembership(request);
      const reader = { userId: currentUser(request).id, mayKeep: keeps(request) };
      return serviceRecord(db, workspaceId, reader, query);
    },
  );

  serve(app, contracts['serviceHours.log'], { preHandler: writing }, async (request, { body }) => {
    const { workspaceId } = currentMembership(request);
    const quarters = quartersOfHours(body.hours);
    // The contract already refuses these; kept so the write never guesses.
    if (quarters === null) throw ApiError.badRequest('Use quarter hours from 0.25 to 24');
    const input = { servedOn: body.servedOn, quarters, what: body.what, note: body.note ?? null };
    const keeper = keeps(request);
    return decided(request, (tx) =>
      logEntry(tx, actorOf(request), { workspaceId, input, keeper, today: seatToday() }),
    );
  });

  serve(
    app,
    contracts['serviceHours.approve'],
    { preHandler: writing },
    async (request, { params: { entryId } }) => {
      const actor = keeper(request);
      const { workspaceId } = currentMembership(request);
      return decided(request, (tx) =>
        decideEntry(tx, actor, { workspaceId, entryId, status: 'approved', reason: null }),
      );
    },
  );

  serve(
    app,
    contracts['serviceHours.decline'],
    { preHandler: writing },
    async (request, { params: { entryId }, body }) => {
      const actor = keeper(request);
      const { workspaceId } = currentMembership(request);
      return decided(request, (tx) =>
        decideEntry(tx, actor, {
          workspaceId,
          entryId,
          status: 'declined',
          reason: body.reason ?? null,
        }),
      );
    },
  );

  serve(
    app,
    contracts['serviceHours.undo'],
    { preHandler: writing },
    async (request, { params: { entryId } }) => {
      const actor = keeper(request);
      const { workspaceId } = currentMembership(request);
      return decided(request, (tx) => undoDecision(tx, actor, { workspaceId, entryId }));
    },
  );

  serve(
    app,
    contracts['serviceHours.goal'],
    {
      preHandler: [requireAuth, requireMembership(db, 'seat:manage'), requireSeats(db), limited],
    },
    async (request, { body: { hours } }) => {
      if (currentUser(request).kind === 'agent') throw ApiError.forbidden();
      const { workspaceId } = currentMembership(request);
      await db.transaction((tx) =>
        setServiceHoursGoal(tx, actorOf(request), { workspaceId, hours }),
      );
      await tell(request);
      return { hours };
    },
  );

  serve(
    app,
    contracts['serviceHours.withdraw'],
    { preHandler: writing },
    async (request, { params: { entryId } }) => {
      const { workspaceId } = currentMembership(request);
      await db.transaction((tx) =>
        withdrawEntry(tx, actorOf(request), { workspaceId, entryId, keeper: keeps(request) }),
      );
      await tell(request);
      return undefined;
    },
  );
}
