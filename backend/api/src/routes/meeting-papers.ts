import { type Database, publishEvent } from '@robis/database';
import {
  contracts,
  MEETING_PAPER_WRITES_PER_MINUTE,
  PAPER_NOTE_WRITES_PER_MINUTE,
} from '@robis/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { committeesShownTo } from '../meetings/committee.ts';
import { tellPaperChanged } from '../meetings/paper-change-told.ts';
import { saveNote } from '../meetings/paper-notes.ts';
import {
  assertPaperShown,
  markRead,
  paperMeeting,
  papersOf,
  setPapers,
} from '../meetings/papers.ts';
import { myPapersChanged } from '../meetings/papers-changed.ts';
import { myPapersToRead } from '../meetings/papers-day.ts';
import { sendPapers } from '../meetings/papers-sent.ts';
import { myPapersToSend } from '../meetings/papers-to-send.ts';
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

/** Your day asks on load and now and then after: far more than a person reads. */
const MY_PAPER_READS_PER_MINUTE = 30;

/**
 * A meeting's papers (a board pack), for every meeting, not only in
 * organization mode. Whoever may read the meeting reads its papers, each
 * only where its document is theirs to open, and marks them as read for
 * themselves, and keep their own notes on them, which nobody else reads
 * unless the writer shares them with the others who may open the paper;
 * whoever may manage the meeting (its organiser, or an admin) sets them,
 * and, as a person, sends them to the people asked once they are ready,
 * and tells them when one changed since.
 * A called-off meeting keeps its papers, read and set as ever.
 * A stranger finds no workspace (404). Your day lists, across every
 * workspace, the meetings coming up with papers still to read, and, for
 * whoever may send them, the meetings whose papers are still to send and
 * those whose sent papers changed since.
 */
export async function meetingPaperRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({
    name: 'meeting-papers',
    limit: MEETING_PAPER_WRITES_PER_MINUTE,
    windowMs: 60_000,
  });
  const reading = [requireAuth, requireMembership(db, 'meeting:read')];
  const writing = [...reading, limited];
  const noting = [
    ...reading,
    rateLimit({
      name: 'meeting-paper-notes',
      limit: PAPER_NOTE_WRITES_PER_MINUTE,
      windowMs: 60_000,
    }),
  ];
  const mineLimited = rateLimit({
    name: 'my-meeting-papers',
    limit: MY_PAPER_READS_PER_MINUTE,
    windowMs: 60_000,
  });

  /** The meeting, and whether the asker may set its papers and send them. */
  async function meetingFor(request: FastifyRequest, meetingId: string) {
    const { workspaceId, role } = currentMembership(request);
    const user = currentUser(request);
    const meeting = await paperMeeting(db, workspaceId, meetingId);
    const canEdit = canManageMeeting(meeting, user.id, role);
    return {
      workspaceId,
      userId: user.id,
      meeting,
      canEdit,
      canSend: canEdit && user.kind !== 'agent',
    };
  }

  /** The paper, shown to the asker, that a person (never an agent) marks for themselves. */
  async function paperFor(request: FastifyRequest, meetingId: string, documentId: string) {
    const { workspaceId, userId, meeting } = await meetingFor(request, meetingId);
    await assertPaperShown(db, workspaceId, meeting.id, documentId, userId);
    if (currentUser(request).kind === 'agent') {
      throw ApiError.forbidden('People mark papers as read, not agents');
    }
    return { workspaceId, meetingId: meeting.id, documentId, userId };
  }

  serve(
    app,
    contracts['meetingPapers.mine'],
    { preHandler: [requireAuth, requirePicture, mineLimited] },
    async (request) => {
      const user = currentUser(request);
      if (user.kind === 'agent') return { meetings: [] };
      return { meetings: await myPapersToRead(db, user, new Date()) };
    },
  );

  serve(
    app,
    contracts['meetingPapers.toSendMine'],
    {
      preHandler: [
        requireAuth,
        requirePicture,
        rateLimit({
          name: 'my-papers-to-send',
          limit: MY_PAPER_READS_PER_MINUTE,
          windowMs: 60_000,
        }),
      ],
    },
    async (request) => {
      const user = currentUser(request);
      // Agents send no papers, so they have none to send.
      if (user.kind === 'agent') return { meetings: [] };
      return { meetings: await myPapersToSend(db, user, new Date()) };
    },
  );

  serve(
    app,
    contracts['meetingPapers.changedMine'],
    {
      preHandler: [
        requireAuth,
        requirePicture,
        rateLimit({
          name: 'my-papers-changed',
          limit: MY_PAPER_READS_PER_MINUTE,
          windowMs: 60_000,
        }),
      ],
    },
    async (request) => {
      const user = currentUser(request);
      // Agents tell nobody a paper changed, so they have none to tell.
      if (user.kind === 'agent') return { meetings: [] };
      return { meetings: await myPapersChanged(db, user, new Date()) };
    },
  );

  serve(
    app,
    contracts['meetingPapers.list'],
    { preHandler: reading },
    async (request, { params: { meetingId } }) => {
      const { workspaceId, userId, meeting, canEdit, canSend } = await meetingFor(
        request,
        meetingId,
      );
      const seesCommittee = committeesShownTo(currentMembership(request).role);
      return papersOf(db, workspaceId, meeting.id, {
        id: userId,
        canEdit,
        canSend,
        seesCommittee,
        readsSharedNotes: currentUser(request).kind !== 'agent',
      });
    },
  );

  serve(
    app,
    contracts['meetingPapers.set'],
    { preHandler: writing },
    async (request, { params: { meetingId }, body: { documentIds } }) => {
      const { workspaceId, role } = currentMembership(request);
      const userId = currentUser(request).id;
      await db.transaction(async (tx) => {
        // Locked, so two saves queue, and checked as it stands.
        const meeting = await paperMeeting(tx, workspaceId, meetingId, { lock: true });
        if (!canManageMeeting(meeting, userId, role)) {
          throw ApiError.forbidden('Only the meeting’s organiser or an admin sets its papers');
        }
        await setPapers(
          tx,
          { ...auditActor(request), id: userId },
          {
            workspaceId,
            meeting,
            documentIds,
          },
        );
      });
      await publishEvent(db, { type: 'meeting.changed', workspaceId, meetingId, actorId: userId });
      const person = currentUser(request).kind !== 'agent';
      return papersOf(db, workspaceId, meetingId, {
        id: userId,
        canEdit: true,
        canSend: person,
        seesCommittee: committeesShownTo(role),
        readsSharedNotes: person,
      });
    },
  );

  serve(
    app,
    contracts['meetingPapers.send'],
    { preHandler: writing },
    async (request, { params: { meetingId } }) => {
      const { workspaceId, role } = currentMembership(request);
      const user = currentUser(request);
      // An agent never sends them, whatever its role.
      if (user.kind === 'agent') throw ApiError.forbidden('People send the papers, not agents');
      const sent = await db.transaction(async (tx) => {
        // Locked, so two sends queue and the second finds the first.
        const meeting = await paperMeeting(tx, workspaceId, meetingId, { lock: true });
        if (!canManageMeeting(meeting, user.id, role)) {
          throw ApiError.forbidden('Only the meeting’s organiser or an admin sends its papers');
        }
        return sendPapers(
          tx,
          { ...auditActor(request), id: user.id },
          {
            workspaceId,
            meeting,
            now: new Date(),
          },
        );
      });
      await publishEvent(db, { type: 'meeting.changed', workspaceId, meetingId, actorId: user.id });
      return sent;
    },
  );

  serve(
    app,
    contracts['meetingPapers.tellChanged'],
    { preHandler: writing },
    async (request, { params: { meetingId, documentId } }) => {
      const { workspaceId, role } = currentMembership(request);
      const user = currentUser(request);
      // As sending: a person, never an agent, whatever its role.
      if (user.kind === 'agent') throw ApiError.forbidden('People tell of papers, not agents');
      const told = await db.transaction(async (tx) => {
        // Locked, so two tells queue and the second finds the words already told.
        const meeting = await paperMeeting(tx, workspaceId, meetingId, { lock: true });
        if (!canManageMeeting(meeting, user.id, role)) {
          throw ApiError.forbidden('Only the meeting’s organiser or an admin tells of its papers');
        }
        return tellPaperChanged(
          tx,
          { ...auditActor(request), id: user.id },
          { workspaceId, meeting, documentId, now: new Date() },
        );
      });
      await publishEvent(db, { type: 'meeting.changed', workspaceId, meetingId, actorId: user.id });
      return told;
    },
  );

  serve(
    app,
    contracts['meetingPapers.read'],
    { preHandler: writing },
    async (request, { params: { meetingId, documentId } }) => {
      await markRead(db, await paperFor(request, meetingId, documentId), true);
      return undefined;
    },
  );

  // A note is the writer's own, shared or not: no event and no trail, not even that one was written.
  serve(
    app,
    contracts['meetingPapers.note'],
    { preHandler: noting },
    async (request, { params: { meetingId, documentId }, body: { text, shared } }) => {
      if (currentUser(request).kind === 'agent') {
        throw ApiError.forbidden('People keep notes on papers, not agents');
      }
      const { workspaceId, userId, meeting } = await meetingFor(request, meetingId);
      const paper = { workspaceId, meetingId: meeting.id, documentId };
      return db.transaction((tx) => saveNote(tx, paper, userId, { text, shared }));
    },
  );

  serve(
    app,
    contracts['meetingPapers.unread'],
    { preHandler: writing },
    async (request, { params: { meetingId, documentId } }) => {
      await markRead(db, await paperFor(request, meetingId, documentId), false);
      return undefined;
    },
  );
}
