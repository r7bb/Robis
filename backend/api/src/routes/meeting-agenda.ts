import { type Database, publishEvent } from '@robis/database';
import { contracts, MEETING_AGENDA_WRITES_PER_MINUTE } from '@robis/shared';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { agendaOf, setAgenda } from '../meetings/agenda.ts';
import { previousAgenda } from '../meetings/agenda-previous.ts';
import { lockRunMeeting, stepAgenda } from '../meetings/agenda-run.ts';
import { paperMeeting } from '../meetings/papers.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { canManageMeeting } from './meetings.ts';

/**
 * A meeting's agenda, for every meeting, not only in organization mode.
 * Whoever may read the meeting reads its agenda, each item's document only
 * where it is theirs to open; whoever may manage the meeting (its
 * organiser, or an admin) sets it, and never an agent. A called-off
 * meeting keeps its agenda. Whoever sets it may read the agenda of the
 * meeting before, to copy, and runs it in the meeting (start, next,
 * finish, start again), though not once the meeting is called off. A
 * stranger finds no workspace (404).
 */
export async function meetingAgendaRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({
    name: 'meeting-agenda',
    limit: MEETING_AGENDA_WRITES_PER_MINUTE,
    windowMs: 60_000,
  });
  const reading = [requireAuth, requireMembership(db, 'meeting:read')];

  serve(
    app,
    contracts['meetingAgenda.list'],
    { preHandler: reading },
    async (request, { params: { meetingId } }) => {
      const { workspaceId, role } = currentMembership(request);
      const user = currentUser(request);
      const meeting = await paperMeeting(db, workspaceId, meetingId);
      const canEdit = user.kind !== 'agent' && canManageMeeting(meeting, user.id, role);
      return agendaOf(db, workspaceId, meeting.id, { id: user.id, canEdit });
    },
  );

  serve(
    app,
    contracts['meetingAgenda.previous'],
    { preHandler: reading },
    async (request, { params: { meetingId } }) => {
      const { workspaceId, role } = currentMembership(request);
      const user = currentUser(request);
      const meeting = await paperMeeting(db, workspaceId, meetingId);
      if (user.kind === 'agent') {
        throw ApiError.forbidden('People set a meeting’s agenda, not agents');
      }
      if (!canManageMeeting(meeting, user.id, role)) {
        throw ApiError.forbidden('Only the meeting’s organiser or an admin sets its agenda');
      }
      return previousAgenda(db, workspaceId, meeting);
    },
  );

  serve(
    app,
    contracts['meetingAgenda.set'],
    { preHandler: [...reading, limited] },
    async (request, { params: { meetingId }, body: { items } }) => {
      const { workspaceId, role } = currentMembership(request);
      const user = currentUser(request);
      const meeting = await db.transaction(async (tx) => {
        // Locked, so two saves queue, and checked as it stands.
        const locked = await paperMeeting(tx, workspaceId, meetingId, { lock: true });
        if (user.kind === 'agent') {
          throw ApiError.forbidden('People set a meeting’s agenda, not agents');
        }
        if (!canManageMeeting(locked, user.id, role)) {
          throw ApiError.forbidden('Only the meeting’s organiser or an admin sets its agenda');
        }
        await setAgenda(
          tx,
          { ...auditActor(request), id: user.id },
          { workspaceId, meeting: locked, items },
        );
        return locked;
      });
      await publishEvent(db, {
        type: 'meeting.changed',
        workspaceId,
        meetingId: meeting.id,
        actorId: user.id,
      });
      return agendaOf(db, workspaceId, meeting.id, { id: user.id, canEdit: true });
    },
  );

  serve(
    app,
    contracts['meetingAgenda.step'],
    { preHandler: [...reading, limited] },
    async (request, { params: { meetingId }, body: { action } }) => {
      const { workspaceId, role } = currentMembership(request);
      const user = currentUser(request);
      const meeting = await db.transaction(async (tx) => {
        // Locked, so two steps queue and each reads the items as the last one left them.
        const locked = await lockRunMeeting(tx, workspaceId, meetingId);
        if (user.kind === 'agent') {
          throw ApiError.forbidden('People run a meeting’s agenda, not agents');
        }
        if (!canManageMeeting(locked, user.id, role)) {
          throw ApiError.forbidden('Only the meeting’s organiser or an admin runs its agenda');
        }
        if (locked.canceledAt) {
          throw ApiError.conflict('That meeting was cancelled', 'meeting_canceled');
        }
        await stepAgenda(tx, auditActor(request), { workspaceId, meeting: locked, action });
        return locked;
      });
      await publishEvent(db, {
        type: 'meeting.changed',
        workspaceId,
        meetingId: meeting.id,
        actorId: user.id,
      });
      return agendaOf(db, workspaceId, meeting.id, { id: user.id, canEdit: true });
    },
  );
}
