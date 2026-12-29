import { type Database, publishEvent } from '@robis/database';
import { contracts } from '@robis/shared';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { applyOrganizationTemplate, setOrganizationMode } from '../organization/write.ts';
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
      const applied = await db.transaction(async (tx) => {
        await setOrganizationMode(tx, actor, workspaceId, body.on);
        return template
          ? applyOrganizationTemplate(tx, { actor, workspaceId, user }, { template, locale })
          : null;
      });
      for (const documentId of applied?.binderIds ?? []) {
        await publishEvent(db, {
          type: 'document.created',
          workspaceId,
          documentId,
          actorId: user.id,
        });
      }
      if (!applied) return { organizationMode: body.on, applied: null };
      const { seatsAdded, datesAdded, quorumSet } = applied;
      return {
        organizationMode: body.on,
        applied: { template: applied.template, seatsAdded, datesAdded, quorumSet },
      };
    },
  );
}
