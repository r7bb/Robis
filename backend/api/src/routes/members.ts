import { forgetTokenWorkspace, revokeAllAgentTokens } from '@robis/auth';
import {
  clearMembershipMedia,
  courseConsents,
  type Database,
  type Executor,
  forgetDrafts,
  leaveAllConversations,
  publishEvent,
  recordAudit,
  takeDownProofs,
  users,
  workspaceMembers,
} from '@robis/database';
import { can, contracts, liveStatus, outranks, type Role, rankOf } from '@robis/shared';
import { and, count, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { forgetChatLinks } from '../chat/forget.ts';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { forgetWatches } from '../issues/board-watches.ts';
import { avatarOf } from '../media/avatars.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { isAgentRole, stopTriaging } from './agents.ts';
import { forgetDashboards } from './dashboards.ts';
import { forgetPlannedTime } from './time-blocks.ts';
import { timeOffFrom } from './time-off.ts';

async function ownerCount(db: Executor, workspaceId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.role, 'OWNER')));

  return row?.n ?? 0;
}

/**
 * The member's role, plus who they are.
 *
 * The identity is joined here rather than looked up at the call sites because
 * the audit trail needs it: an entry reading "changed a member from admin to
 * member" without naming the member records that something happened and not
 * what. The trail names them by username, never by email or real name, and
 * stores it as it was, so the entry stays truthful after a rename.
 */
export async function findMember(db: Executor, workspaceId: string, userId: string) {
  const [row] = await db
    .select({ role: workspaceMembers.role, username: users.username, kind: users.kind })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)))
    .limit(1);

  return row ?? null;
}

/**
 * You may not hand out authority you do not have. An admin promoting someone to
 * owner would be an escalation path around `workspace:delete`.
 */
export function assertCanGrant(actor: Role, target: Role) {
  if (rankOf(target) > rankOf(actor)) {
    throw ApiError.forbidden(`You cannot grant a role above your own (${actor})`);
  }
}

/**
 * You may only act on members you outrank. Owners are the exception: they can
 * manage their peers, otherwise a workspace with two owners could never remove
 * either of them.
 */
export function assertCanManage(actor: Role, target: Role) {
  if (actor === 'OWNER') return;
  if (!outranks(actor, target)) {
    throw ApiError.forbidden(`You cannot manage a member with the ${target} role`);
  }
}

export async function memberRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  serve(
    app,
    contracts['members.list'],
    { preHandler: [requireAuth, requireMembership(db, 'member:read')] },
    async (request) => {
      const { workspaceId, role } = currentMembership(request);

      const members = await db
        .select({
          userId: users.id,
          email: users.email,
          name: users.name,
          username: users.username,
          kind: users.kind,
          role: workspaceMembers.role,
          joinedAt: workspaceMembers.createdAt,
          title: workspaceMembers.title,
          bio: workspaceMembers.bio,
          pronouns: workspaceMembers.pronouns,
          avatarKind: users.avatarKind,
          avatarRef: users.avatarRef,
          avatarUpdatedAt: users.avatarUpdatedAt,
          localTimeZone: users.localTimeZone,
          statusEmoji: users.statusEmoji,
          statusText: users.statusText,
          statusUntil: users.statusUntil,
          timeOff: users.timeOff,
          observerSince: workspaceMembers.observerSince,
        })
        .from(workspaceMembers)
        .innerJoin(users, eq(users.id, workspaceMembers.userId))
        .where(eq(workspaceMembers.workspaceId, workspaceId))
        .orderBy(workspaceMembers.createdAt);

      /*
       * Teammates know each other by username. Email addresses are for the
       * people who manage membership; everyone else sees null, so an address
       * is not handed to every guest in the room.
       */
      const seesEmail = can(role, 'member:invite');
      const now = new Date();
      // Days away from yesterday on, and not to guests: a team's own business.
      const fromDay = timeOffFrom(now);
      const seesTimeOff = role !== 'GUEST';
      return {
        members: members.map(
          ({
            avatarKind,
            avatarRef,
            avatarUpdatedAt,
            statusEmoji,
            statusText,
            statusUntil,
            timeOff,
            observerSince,
            ...member
          }) => ({
            ...member,
            observer: observerSince !== null,
            status: liveStatus({ statusEmoji, statusText, statusUntil }, now),
            timeOff: seesTimeOff ? timeOff.filter((day) => day >= fromDay) : [],
            // An agent's address is a placeholder nobody reads (B5).
            email: seesEmail && member.kind === 'human' ? member.email : null,
            avatar: avatarOf({ id: member.userId, avatarKind, avatarRef, avatarUpdatedAt }),
          }),
        ),
      };
    },
  );

  serve(
    app,
    contracts['members.setRole'],
    { preHandler: [requireAuth, requireMembership(db, 'member:set_role')] },
    async (request, { params: { userId }, body: input }) => {
      const actor = currentUser(request);
      const { workspaceId, role: actorRole } = currentMembership(request);

      // Self-service role changes are always an escalation or an accident.
      if (userId === actor.id) {
        throw ApiError.forbidden('You cannot change your own role');
      }

      const target = await findMember(db, workspaceId, userId);
      if (!target) throw ApiError.notFound('That user is not a member of this workspace');

      assertCanManage(actorRole, target.role);
      assertCanGrant(actorRole, input.role);
      // An agent never manages people, whoever would promote it (B5).
      if (target.kind === 'agent' && !isAgentRole(input.role)) {
        throw new ApiError(403, 'agent_role', 'An agent can be a member or a guest, nothing more');
      }

      // Demoting the last owner would leave the workspace with nobody able to
      // delete it or promote a replacement.
      if (
        target.role === 'OWNER' &&
        input.role !== 'OWNER' &&
        (await ownerCount(db, workspaceId)) <= 1
      ) {
        throw ApiError.conflict('A workspace must keep at least one owner', 'last_owner');
      }

      const updated = await db.transaction(async (tx) => {
        // A role that may not see its own record may not show it either:
        // any page they published here comes down in the same change, its
        // lock taken before the membership row's, as a publish takes them.
        if (!can(input.role, 'contribution:read_own')) {
          await takeDownProofs(tx, userId, workspaceId);
        }
        const [row] = await tx
          .update(workspaceMembers)
          // Only a guest observes (D5): anyone made more stops in the same change.
          .set(
            input.role === 'GUEST'
              ? { role: input.role }
              : { role: input.role, observerSince: null },
          )
          .where(
            and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)),
          )
          .returning({ role: workspaceMembers.role });

        if (!row) throw ApiError.notFound('That user is not a member of this workspace');

        // Their answer to course mode was given in the old role: asked again
        // in the new one (D5), and a guest made member never brings one along.
        if (target.role !== input.role) {
          await tx
            .delete(courseConsents)
            .where(
              and(eq(courseConsents.workspaceId, workspaceId), eq(courseConsents.userId, userId)),
            );
        }

        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'member',
          entityId: userId,
          eventType: 'member.role_changed',
          payload: { from: target.role, to: input.role },
          personal: { subjectId: userId, fields: { username: target.username } },
        });

        return row;
      });

      await publishEvent(db, { type: 'member.changed', workspaceId, actorId: actor.id });

      return { member: { userId, role: updated?.role ?? input.role } };
    },
  );

  serve(
    app,
    contracts['members.remove'],
    { preHandler: [requireAuth, requireMembership(db, 'member:remove')] },
    async (request, { params: { userId } }) => {
      const actor = currentUser(request);
      const { workspaceId, role: actorRole } = currentMembership(request);

      if (userId === actor.id) {
        throw ApiError.badRequest('Use DELETE /members/me to leave a workspace', 'use_leave');
      }

      const target = await findMember(db, workspaceId, userId);
      if (!target) throw ApiError.notFound('That user is not a member of this workspace');

      assertCanManage(actorRole, target.role);

      if (target.role === 'OWNER' && (await ownerCount(db, workspaceId)) <= 1) {
        throw ApiError.conflict('A workspace must keep at least one owner', 'last_owner');
      }

      await db.transaction(async (tx) => {
        // Their proof of work page here goes: it names the workspace. First,
        // so its lock is taken before the membership row's, as a publish
        // takes them; the other way round the two could deadlock.
        await takeDownProofs(tx, userId, workspaceId);
        // Their stories and cover go with them (B2): no longer one of the team here.
        await clearMembershipMedia(tx, workspaceId, userId);
        // Their direct conversations end for them, and stay ended if they come back.
        await leaveAllConversations(tx, workspaceId, userId);
        await forgetWatches(tx, workspaceId, userId);
        await forgetPlannedTime(tx, workspaceId, userId);
        await forgetDashboards(tx, workspaceId, userId);
        await forgetDrafts(tx, userId, workspaceId);
        await forgetTokenWorkspace(tx, userId, workspaceId);
        await forgetChatLinks(tx, workspaceId, userId);
        const removed = await tx
          .delete(workspaceMembers)
          .where(
            and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)),
          )
          .returning({ userId: workspaceMembers.userId });

        if (removed.length === 0) {
          throw ApiError.notFound('That user is not a member of this workspace');
        }
        // An agent removed here loses its tokens too, as through the agent
        // routes, so none comes back to life if it is ever added again (B5).
        if (target.kind === 'agent') {
          await revokeAllAgentTokens(tx, { agentId: userId, workspaceId });
          await stopTriaging(tx, workspaceId, userId);
        }

        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'member',
          entityId: userId,
          eventType: 'member.removed',
          payload: { role: target.role },
          personal: { subjectId: userId, fields: { username: target.username } },
        });
      });

      return undefined;
    },
  );

  /**
   * Leaving is not a privileged action, so it only requires membership -- a
   * guest can walk out. The last owner still cannot, since that would strand
   * the workspace.
   */
  serve(
    app,
    contracts['members.leave'],
    {
      preHandler: [requireAuth, requireMembership(db, 'workspace:read', { allowUnsettled: true })],
    },
    async (request) => {
      const actor = currentUser(request);
      const { workspaceId, role } = currentMembership(request);

      // An agent is removed by an admin, who sees its tokens go with it (B5).
      if (actor.kind === 'agent') {
        throw new ApiError(
          403,
          'agent_cannot_leave',
          'An admin removes an agent from the workspace',
        );
      }

      if (role === 'OWNER' && (await ownerCount(db, workspaceId)) <= 1) {
        throw ApiError.conflict(
          'Promote another owner before leaving this workspace',
          'last_owner',
        );
      }

      await db.transaction(async (tx) => {
        // Proof pages first, their lock before the membership row's (see remove).
        await takeDownProofs(tx, actor.id, workspaceId);
        await clearMembershipMedia(tx, workspaceId, actor.id);
        await leaveAllConversations(tx, workspaceId, actor.id);
        await forgetWatches(tx, workspaceId, actor.id);
        await forgetPlannedTime(tx, workspaceId, actor.id);
        await forgetDashboards(tx, workspaceId, actor.id);
        await forgetDrafts(tx, actor.id, workspaceId);
        await forgetTokenWorkspace(tx, actor.id, workspaceId);
        await forgetChatLinks(tx, workspaceId, actor.id);
        const left = await tx
          .delete(workspaceMembers)
          .where(
            and(
              eq(workspaceMembers.workspaceId, workspaceId),
              eq(workspaceMembers.userId, actor.id),
            ),
          )
          .returning({ userId: workspaceMembers.userId });

        if (left.length === 0) throw ApiError.notFound('Workspace not found');

        // The actor is the person leaving, so their id is already on the
        // event; the role is the only fact worth adding.
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'member',
          entityId: actor.id,
          eventType: 'member.left',
          payload: { role },
        });
      });

      return undefined;
    },
  );
}
