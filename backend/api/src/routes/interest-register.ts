import type { Database } from '@robis/database';
import { can, contracts, INTEREST_WRITES_PER_MINUTE } from '@robis/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { meetingHints } from '../interests/hints.ts';
import { dueOnRoster, entryView, myDueRegisters, registerOf } from '../interests/store.ts';
import { addEntry, changeEntry, confirmRegister, removeEntry } from '../interests/write.ts';
import { paperMeeting } from '../meetings/papers.ts';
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

/** Your day asks on load and now and then after: far more than a person reads. */
const MY_DUE_READS_PER_MINUTE = 30;

/**
 * The register of interests (organization mode). Every route needs
 * `reimbursement:file`: members and up, never a guest or an agent, as the
 * dues and service hours records do. A stranger finds no workspace (404);
 * where seats are not offered, nor is this (`requireSeats`, 404). Every
 * member reads the whole register; each adds, changes, removes and
 * confirms only their own, and an owner or admin is refused (403) anyone
 * else's entry like everyone. Who is due to confirm is told to an owner
 * or admin for everyone, and to anyone else only for themselves. The
 * hints on a meeting (which of its agenda items and papers mention a name
 * you watch for) need only `meeting:read`, as the pack does, and are
 * empty for anyone not on the roster today and where organization mode is
 * off.
 */
export async function interestRegisterRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({
    name: 'interest-register',
    limit: INTEREST_WRITES_PER_MINUTE,
    windowMs: 60_000,
  });
  const reading = [requireAuth, requireMembership(db, 'reimbursement:file'), requireSeats(db)];
  const writing = [...reading, limited];

  /** The person writing: never an agent, whatever its role says. */
  function writer(request: FastifyRequest) {
    const user = currentUser(request);
    if (user.kind === 'agent') {
      throw ApiError.forbidden('People keep their own register of interests, not agents');
    }
    return { ...auditActor(request), id: user.id };
  }

  serve(app, contracts['interests.list'], { preHandler: reading }, async (request) => {
    const { workspaceId, role } = currentMembership(request);
    const user = currentUser(request);
    const canManage = can(role, 'seat:manage') && user.kind !== 'agent';
    const [people, due] = await Promise.all([
      registerOf(db, workspaceId, user.id),
      dueOnRoster(db, workspaceId, new Date()),
    ]);
    const shown = (userId: string) => due.has(userId) && (canManage || userId === user.id);
    return {
      people,
      mine: user.id,
      canManage,
      due: people.filter((person) => shown(person.userId)).map((person) => person.userId),
      dueCount: canManage ? due.size : null,
    };
  });

  serve(app, contracts['interests.create'], { preHandler: writing }, async (request, { body }) => {
    const { workspaceId } = currentMembership(request);
    const actor = writer(request);
    const row = await db.transaction((tx) => addEntry(tx, actor, workspaceId, body));
    return { entry: entryView(row) };
  });

  serve(
    app,
    contracts['interests.update'],
    { preHandler: writing },
    async (request, { params: { entryId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const actor = writer(request);
      const row = await db.transaction((tx) =>
        changeEntry(tx, actor, { workspaceId, entryId, input: body }),
      );
      return { entry: entryView(row) };
    },
  );

  serve(
    app,
    contracts['interests.remove'],
    { preHandler: writing },
    async (request, { params: { entryId } }) => {
      const { workspaceId } = currentMembership(request);
      const actor = writer(request);
      await db.transaction((tx) => removeEntry(tx, actor, { workspaceId, entryId }));
      return undefined;
    },
  );

  serve(app, contracts['interests.confirm'], { preHandler: writing }, async (request) => {
    const { workspaceId } = currentMembership(request);
    const actor = writer(request);
    const confirmedAt = await db.transaction((tx) => confirmRegister(tx, actor, workspaceId));
    return { confirmedAt };
  });

  serve(
    app,
    contracts['interests.meetingHints'],
    { preHandler: [requireAuth, requireMembership(db, 'meeting:read')] },
    async (request, { params: { meetingId } }) => {
      const { workspaceId, role } = currentMembership(request);
      const user = currentUser(request);
      const meeting = await paperMeeting(db, workspaceId, meetingId);
      const viewer = { id: user.id, agent: user.kind === 'agent', role };
      return { hints: await meetingHints(db, workspaceId, meeting.id, viewer) };
    },
  );

  serve(
    app,
    contracts['interests.dueMine'],
    {
      preHandler: [
        requireAuth,
        requirePicture,
        rateLimit({
          name: 'my-interest-confirmations',
          limit: MY_DUE_READS_PER_MINUTE,
          windowMs: 60_000,
        }),
      ],
    },
    async (request) => {
      const user = currentUser(request);
      if (user.kind === 'agent') return { workspaces: [] };
      return { workspaces: await myDueRegisters(db, user, new Date()) };
    },
  );
}
