import { type Database, publishEvent } from '@robis/database';
import {
  contracts,
  MEETING_AGENDA_WRITES_PER_MINUTE,
  readsClosedSession,
  seatToday,
} from '@robis/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { actionsArising } from '../meetings/actions-arising.ts';
import { agendaOf, setAgenda } from '../meetings/agenda.ts';
import { consentViewer, moveConsentAgenda, pullItem } from '../meetings/agenda-consent.ts';
import { setItemPaper } from '../meetings/agenda-paper.ts';
import { previousAgenda } from '../meetings/agenda-previous.ts';
import { lockRunMeeting, stepAgenda } from '../meetings/agenda-run.ts';
import { paperMeeting } from '../meetings/papers.ts';
import { setPapersDue } from '../meetings/papers-due.ts';
import { myPapersDue } from '../meetings/papers-due-day.ts';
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
import { canManageMeeting } from './meetings.ts';
import { localeOf } from './seats.ts';

/** Your day asks on load and now and then after: far more than a person reads. */
const MY_PAPERS_DUE_READS_PER_MINUTE = 30;

/**
 * A meeting's agenda, for every meeting, not only in organization mode.
 * Whoever may read the meeting reads its agenda, each item's document only
 * where it is theirs to open; whoever may manage the meeting (its
 * organiser, or an admin) sets it, and never an agent. A called-off
 * meeting keeps its agenda. Whoever sets it may read the agenda of the
 * meeting before, to copy, and runs it in the meeting (start, next,
 * finish, start again), though not once the meeting is called off. A
 * member who takes part in motions takes an item out of the consent
 * agenda; in organization mode, a voting seat's holder moves the motion
 * to adopt it. Whoever reads the agenda reads the actions from the last
 * meeting above it, each issue only as far as its board lets them. A
 * closed session item reads in full only for members and up; a guest or
 * an agent gets it with no title, notes, presenter or document. Whoever
 * sets the agenda sets the meeting's papers deadline with it; Your day
 * lists, across every workspace, the items you present still waiting for
 * their paper; an item's presenter (or whoever sets the agenda) links,
 * changes or takes off that paper on its own, under the same lock as a
 * save. A stranger finds no workspace (404).
 */
export async function meetingAgendaRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({
    name: 'meeting-agenda',
    limit: MEETING_AGENDA_WRITES_PER_MINUTE,
    windowMs: 60_000,
  });
  const reading = [requireAuth, requireMembership(db, 'meeting:read')];
  const takingPart = [requireAuth, requireMembership(db, 'motion:take_part'), limited];

  /** The agenda as the asker now reads it. */
  async function answer(request: FastifyRequest, meetingId: string, canEdit?: boolean) {
    const { workspaceId, role } = currentMembership(request);
    const user = currentUser(request);
    const agent = user.kind === 'agent';
    const mayEdit =
      canEdit ??
      (!agent && canManageMeeting(await paperMeeting(db, workspaceId, meetingId), user.id, role));
    const may = await consentViewer(db, workspaceId, { id: user.id, role, agent });
    const readsClosed = readsClosedSession({ role, agent });
    return agendaOf(db, workspaceId, meetingId, {
      id: user.id,
      agent,
      canEdit: mayEdit,
      readsClosed,
      ...may,
    });
  }

  /** Tell open pages the meeting changed. */
  function tell(request: FastifyRequest, meetingId: string) {
    return publishEvent(db, {
      type: 'meeting.changed',
      workspaceId: currentMembership(request).workspaceId,
      meetingId,
      actorId: currentUser(request).id,
    });
  }

  serve(
    app,
    contracts['meetingAgenda.list'],
    { preHandler: reading },
    async (request, { params: { meetingId } }) => {
      const { workspaceId, role } = currentMembership(request);
      const user = currentUser(request);
      const meeting = await paperMeeting(db, workspaceId, meetingId);
      const canEdit = user.kind !== 'agent' && canManageMeeting(meeting, user.id, role);
      return answer(request, meeting.id, canEdit);
    },
  );

  serve(
    app,
    contracts['meetingActions.arising'],
    { preHandler: reading },
    async (request, { params: { meetingId } }) => {
      const { workspaceId } = currentMembership(request);
      const meeting = await paperMeeting(db, workspaceId, meetingId);
      return actionsArising(db, workspaceId, meeting.id, currentUser(request).id);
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
      return previousAgenda(db, workspaceId, meeting, readsClosedSession({ role, agent: false }));
    },
  );

  serve(
    app,
    contracts['meetingAgenda.set'],
    { preHandler: [...reading, limited] },
    async (request, { params: { meetingId }, body: { items, papersDueOn } }) => {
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
        if (papersDueOn !== undefined) {
          await setPapersDue(tx, auditActor(request), {
            workspaceId,
            meeting: locked,
            on: papersDueOn,
          });
        }
        await setAgenda(
          tx,
          { ...auditActor(request), id: user.id },
          {
            workspaceId,
            meeting: locked,
            items,
            readsClosed: readsClosedSession({ role, agent: false }),
          },
        );
        return locked;
      });
      await tell(request, meeting.id);
      return answer(request, meeting.id, true);
    },
  );

  serve(
    app,
    contracts['meetingAgenda.setPaper'],
    { preHandler: [...reading, limited] },
    async (request, { params: { meetingId, itemId }, body: { documentId } }) => {
      const { workspaceId, role } = currentMembership(request);
      const user = currentUser(request);
      const agent = user.kind === 'agent';
      const { id, changed } = await db.transaction(async (tx) => {
        // The same lock an agenda save takes, so the two queue.
        const locked = await paperMeeting(tx, workspaceId, meetingId, { lock: true });
        const asker = {
          agent,
          manages: !agent && canManageMeeting(locked, user.id, role),
          readsClosed: readsClosedSession({ role, agent }),
        };
        const done = await setItemPaper(
          tx,
          { ...auditActor(request), id: user.id },
          { workspaceId, meeting: locked, itemId, documentId, asker, now: new Date() },
        );
        return { id: locked.id, changed: done };
      });
      if (changed) await tell(request, id);
      return answer(request, id);
    },
  );

  serve(
    app,
    contracts['meetingAgenda.papersDueMine'],
    {
      preHandler: [
        requireAuth,
        requirePicture,
        rateLimit({
          name: 'my-papers-due',
          limit: MY_PAPERS_DUE_READS_PER_MINUTE,
          windowMs: 60_000,
        }),
      ],
    },
    async (request) => {
      const user = currentUser(request);
      if (user.kind === 'agent') return { items: [] };
      return { items: await myPapersDue(db, user, new Date()) };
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
      await tell(request, meeting.id);
      return answer(request, meeting.id, true);
    },
  );

  serve(
    app,
    contracts['meetingAgenda.pull'],
    { preHandler: takingPart },
    async (request, { params: { meetingId, itemId } }) => {
      const { workspaceId } = currentMembership(request);
      const user = currentUser(request);
      if (user.kind === 'agent') {
        throw ApiError.forbidden('People take items off the consent agenda, not agents');
      }
      const actor = { ...auditActor(request), id: user.id };
      const pulled = await db.transaction((tx) =>
        pullItem(tx, actor, { workspaceId, meetingId, itemId }),
      );
      if (pulled.changed) await tell(request, pulled.meetingId);
      return answer(request, pulled.meetingId);
    },
  );

  serve(
    app,
    contracts['meetingAgenda.moveConsent'],
    // Only where organization mode offers motions, as their own routes are.
    {
      preHandler: [
        requireAuth,
        requireMembership(db, 'motion:take_part'),
        requireSeats(db),
        limited,
      ],
    },
    async (request, { params: { meetingId }, body: { seatId } }) => {
      const { workspaceId, role } = currentMembership(request);
      const user = currentUser(request);
      const actor = { ...auditActor(request), id: user.id };
      const viewer = { id: user.id, role, agent: user.kind === 'agent' };
      const locale = await localeOf(db, user.id);
      const moved = await db.transaction((tx) =>
        moveConsentAgenda(tx, actor, {
          workspaceId,
          viewer,
          today: seatToday(),
          meetingId,
          seatId,
          locale,
        }),
      );
      await tell(request, moved);
      await publishEvent(db, {
        type: 'motions.changed',
        workspaceId,
        meetingId: moved,
        actorId: null,
      });
      return answer(request, moved);
    },
  );
}
