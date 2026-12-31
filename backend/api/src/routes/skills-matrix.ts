import { type Database, publishEvent } from '@robis/database';
import { can, contracts, SKILL_WRITES_PER_MINUTE, seatToday } from '@robis/shared';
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
import { matrixOf, skillView } from '../skills/store.ts';
import { addSkill, addSkills, changeSkill, rateSkill, removeSkill } from '../skills/write.ts';

/**
 * The board skills matrix (organization mode). Reading and rating need
 * `reimbursement:file`: members and up, never a guest or an agent, as the
 * register of interests does; keeping the list of skills needs
 * `seat:manage` (owners and admins). A stranger finds no workspace (404);
 * where seats are not offered, nor is this (`requireSeats`, 404). A rating
 * is always the caller's own: no route takes whose it is, so an owner or
 * admin rates nobody but themselves. Every change tells open pages, which
 * read the matrix again.
 */
export async function skillsMatrixRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({
    name: 'skills-matrix',
    limit: SKILL_WRITES_PER_MINUTE,
    windowMs: 60_000,
  });
  const reading = [requireAuth, requireMembership(db, 'reimbursement:file'), requireSeats(db)];
  const rating = [...reading, limited];
  const managing = [requireAuth, requireMembership(db, 'seat:manage'), requireSeats(db), limited];

  const changed = (workspaceId: string) =>
    publishEvent(db, { type: 'skills.changed', workspaceId, actorId: null });

  /** The person writing: never an agent, whatever its role says. */
  function writer(request: FastifyRequest) {
    const user = currentUser(request);
    if (user.kind === 'agent') {
      throw ApiError.forbidden('People keep the skills matrix, not agents');
    }
    return { ...auditActor(request), id: user.id };
  }

  serve(app, contracts['skills.list'], { preHandler: reading }, async (request) => {
    const { workspaceId, role } = currentMembership(request);
    const user = currentUser(request);
    return {
      ...(await matrixOf(db, workspaceId, seatToday())),
      mine: user.id,
      canManage: can(role, 'seat:manage') && user.kind !== 'agent',
    };
  });

  serve(app, contracts['skills.create'], { preHandler: managing }, async (request, { body }) => {
    const { workspaceId } = currentMembership(request);
    const actor = writer(request);
    const row = await db.transaction((tx) => addSkill(tx, actor, workspaceId, body));
    await changed(workspaceId);
    return { skill: skillView(row) };
  });

  serve(app, contracts['skills.addMany'], { preHandler: managing }, async (request, { body }) => {
    const { workspaceId } = currentMembership(request);
    const actor = writer(request);
    const added = await db.transaction((tx) => addSkills(tx, actor, workspaceId, body.skills));
    if (added > 0) await changed(workspaceId);
    return { added };
  });

  serve(
    app,
    contracts['skills.update'],
    { preHandler: managing },
    async (request, { params: { skillId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const actor = writer(request);
      const row = await db.transaction((tx) =>
        changeSkill(tx, actor, { workspaceId, skillId, input: body }),
      );
      await changed(workspaceId);
      return { skill: skillView(row) };
    },
  );

  serve(
    app,
    contracts['skills.remove'],
    { preHandler: managing },
    async (request, { params: { skillId } }) => {
      const { workspaceId } = currentMembership(request);
      const actor = writer(request);
      await db.transaction((tx) => removeSkill(tx, actor, { workspaceId, skillId }));
      await changed(workspaceId);
      return undefined;
    },
  );

  serve(
    app,
    contracts['skills.rate'],
    { preHandler: rating },
    async (request, { params: { skillId }, body: { level } }) => {
      const { workspaceId } = currentMembership(request);
      const actor = writer(request);
      const saved = await db.transaction((tx) =>
        rateSkill(tx, actor, { workspaceId, skillId, level }),
      );
      await changed(workspaceId);
      return { level: saved };
    },
  );
}
