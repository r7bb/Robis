import type { Database } from '@robis/database';
import { contracts } from '@robis/shared';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { setMeetingNoticeDays } from '../meetings/notice-period.ts';
import { setProxiesAllowed } from '../motions/proxy.ts';
import { requireSeats } from '../organization/store.ts';
import { switchOrganization, tellBindersMade } from '../organization/write.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { localeOf } from './seats.ts';

/** Changes one admin may make in a minute. */
const CHANGES_PER_MINUTE = 20;

/**
 * Organization mode (O8): an admin's one setting, "This is a student
 * organization", which offers seats and their binders, handovers, motions
 * and votes, minutes and the organization calendar together, and, turning
 * it on, a template to start from. Never an agent's to change: it decides
 * what everyone here sees, and seats are never an agent's to manage.
 */
export async function organizationRoutes(app: FastifyInstance, { db }: { db: Database }) {
  const changeLimit = rateLimit({
    name: 'organization-change',
    limit: CHANGES_PER_MINUTE,
    windowMs: 60_000,
  });

  /**
   * On, then the template if one was asked for, in one transaction: a
   * template that fails leaves the switch as it was. The binders a
   * template made are told to open pages once committed.
   */
  serve(
    app,
    contracts['organization.set'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:update'), changeLimit] },
    async (request, { body }) => {
      const { workspaceId } = currentMembership(request);
      const user = currentUser(request);
      if (user.kind === 'agent') {
        throw new ApiError(403, 'agent_organization', 'An agent never changes organization mode');
      }
      if (body.template && !body.on) {
        throw ApiError.badRequest('A template is only for turning it on', 'template_needs_on');
      }
      const template = body.template;
      const locale = template ? await localeOf(db, user.id) : 'en';
      const actor = { ...auditActor(request), id: user.id };
      const applied = await db.transaction((tx) =>
        switchOrganization(tx, { actor, workspaceId, user }, { on: body.on, template, locale }),
      );
      await tellBindersMade(db, { workspaceId, actorId: user.id }, applied?.binderIds ?? []);
      if (!applied) return { organizationMode: body.on, applied: null };
      const { seatsAdded, datesAdded, quorumSet } = applied;
      return {
        organizationMode: body.on,
        applied: { template: applied.template, seatsAdded, datesAdded, quorumSet },
      };
    },
  );

  /**
   * Allow proxies at meetings, or stop allowing them: an owner's or
   * admin's, never an agent's, and only where organization mode is on.
   */
  serve(
    app,
    contracts['organization.proxies'],
    {
      preHandler: [
        requireAuth,
        requireMembership(db, 'workspace:update'),
        requireSeats(db),
        changeLimit,
      ],
    },
    async (request, { body: { allow } }) => {
      const { workspaceId } = currentMembership(request);
      const user = currentUser(request);
      if (user.kind === 'agent') {
        throw new ApiError(403, 'agent_organization', 'An agent never changes organization mode');
      }
      const allowProxies = await db.transaction((tx) =>
        setProxiesAllowed(tx, auditActor(request), { workspaceId, allow }),
      );
      return { allowProxies };
    },
  );

  /**
   * The days of notice a meeting asks for under the body's own rules, or
   * none: an owner's or admin's, never an agent's, and only where
   * organization mode is on. Robis warns of short notice; it never stops
   * a meeting.
   */
  serve(
    app,
    contracts['organization.meetingNotice'],
    {
      preHandler: [
        requireAuth,
        requireMembership(db, 'workspace:update'),
        requireSeats(db),
        changeLimit,
      ],
    },
    async (request, { body: { days } }) => {
      const { workspaceId } = currentMembership(request);
      if (currentUser(request).kind === 'agent') {
        throw new ApiError(403, 'agent_organization', 'An agent never changes organization mode');
      }
      const meetingNoticeDays = await db.transaction((tx) =>
        setMeetingNoticeDays(tx, auditActor(request), { workspaceId, days }),
      );
      return { meetingNoticeDays };
    },
  );
}
