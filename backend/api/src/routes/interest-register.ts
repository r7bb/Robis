import type { Database } from '@robis/database';
import { can, contracts, INTEREST_WRITES_PER_MINUTE } from '@robis/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { entryView, registerOf } from '../interests/store.ts';
import { addEntry, changeEntry, confirmRegister, removeEntry } from '../interests/write.ts';
import { requireSeats } from '../organization/store.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/**
 * The register of interests (organization mode). Every route needs
 * `reimbursement:file`: members and up, never a guest or an agent, as the
 * dues and service hours records do. A stranger finds no workspace (404);
 * where seats are not offered, nor is this (`requireSeats`, 404). Every
 * member reads the whole register; each adds, changes, removes and
 * confirms only their own, and an owner or admin is refused (403) anyone
 * else's entry like everyone.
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
    return {
      people: await registerOf(db, workspaceId, user.id),
      mine: user.id,
      canManage: can(role, 'seat:manage') && user.kind !== 'agent',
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
}
