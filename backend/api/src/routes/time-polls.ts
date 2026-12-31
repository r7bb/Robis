import { type Database, publishEvent } from '@robis/database';
import { can, contracts, TIME_POLL_WRITES_PER_MINUTE } from '@robis/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { type PollRow, pollIn, pollsFor, pollView, type Viewer } from '../time-polls/read.ts';
import {
  answerPoll,
  assertAhead,
  closePoll,
  createPoll,
  deletePoll,
  schedulePoll,
} from '../time-polls/write.ts';

/**
 * "Find a time" polls, in every workspace. Whoever may schedule a meeting
 * offers candidate times to people in the workspace; the people asked
 * (the maker always among them) see the poll and say which times suit
 * them; its maker, or an admin, makes the meeting at one time, or closes
 * or deletes it. People answer, never agents. A stranger finds no
 * workspace, and a poll the asker is not asked to and may not manage is
 * not found (404).
 */
export async function timePollRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({
    name: 'time-polls',
    limit: TIME_POLL_WRITES_PER_MINUTE,
    windowMs: 60_000,
  });
  const reading = [requireAuth, requireMembership(db, 'meeting:read')];
  const writing = [...reading, limited];

  /** Open pages read the polls again: no ids, as each reader sees only theirs. */
  const told = (workspaceId: string) =>
    publishEvent(db, { type: 'time_polls.changed', workspaceId, actorId: null });

  /** The asker, and whether they may manage a poll: its maker, as for their own meeting, or an admin. */
  function viewerOf(request: FastifyRequest): Viewer {
    const { role } = currentMembership(request);
    const id = currentUser(request).id;
    return {
      id,
      mayManage: (poll: PollRow) =>
        poll.createdBy === id ? can(role, 'meeting:manage_own') : can(role, 'meeting:manage_any'),
    };
  }

  /** A person, never an agent: a poll asks people when they are free. */
  function assertPerson(request: FastifyRequest) {
    if (currentUser(request).kind === 'agent') {
      throw ApiError.forbidden('People find a time to meet, not agents');
    }
  }

  /** The poll held for a change by its maker or an admin. */
  async function managed(tx: Parameters<typeof pollIn>[0], request: FastifyRequest, id: string) {
    const viewer = viewerOf(request);
    const poll = await pollIn(tx, currentMembership(request).workspaceId, id, viewer, 'update');
    if (!viewer.mayManage(poll)) {
      throw ApiError.forbidden('Only the poll’s maker or an admin may do that');
    }
    return poll;
  }

  serve(app, contracts['timePolls.list'], { preHandler: reading }, async (request) => {
    const { workspaceId } = currentMembership(request);
    return { polls: await pollsFor(db, workspaceId, viewerOf(request), new Date()) };
  });

  serve(
    app,
    contracts['timePolls.create'],
    { preHandler: [requireAuth, requireMembership(db, 'meeting:create'), limited] },
    async (request, { body }) => {
      assertPerson(request);
      assertAhead(body.options, new Date());
      const { workspaceId } = currentMembership(request);
      const actor = { ...auditActor(request), id: currentUser(request).id };
      const pollId = await db.transaction((tx) =>
        createPoll(tx, actor, workspaceId, {
          title: body.title,
          note: body.note || null,
          durationMinutes: body.durationMinutes,
          timeZone: body.timeZone,
          options: body.options,
          peopleIds: body.peopleIds,
        }),
      );
      await told(workspaceId);
      return { poll: await pollView(db, workspaceId, pollId, viewerOf(request)) };
    },
  );

  serve(
    app,
    contracts['timePolls.answer'],
    { preHandler: writing },
    async (request, { params: { pollId }, body: { answers } }) => {
      assertPerson(request);
      const { workspaceId } = currentMembership(request);
      const viewer = viewerOf(request);
      await db.transaction(async (tx) => {
        // Shared, so an answer waits for a schedule or close under way, and sees it.
        const poll = await pollIn(tx, workspaceId, pollId, viewer, 'share');
        if (!poll.asked) throw ApiError.forbidden('Only the people asked answer a poll');
        await answerPoll(tx, poll, viewer.id, answers);
      });
      await told(workspaceId);
      return { poll: await pollView(db, workspaceId, pollId, viewer) };
    },
  );

  serve(
    app,
    contracts['timePolls.schedule'],
    { preHandler: writing },
    async (request, { params: { pollId }, body: { optionId } }) => {
      assertPerson(request);
      const { workspaceId } = currentMembership(request);
      const actor = { ...auditActor(request), id: currentUser(request).id };
      const meeting = await db.transaction(async (tx) =>
        schedulePoll(tx, actor, await managed(tx, request, pollId), { optionId, now: new Date() }),
      );
      // Live pages read their meetings again, as for one scheduled by hand.
      await publishEvent(db, {
        type: 'meeting.changed',
        workspaceId,
        meetingId: meeting.id,
        actorId: actor.id,
      });
      return { poll: await pollView(db, workspaceId, pollId, viewerOf(request)) };
    },
  );

  serve(
    app,
    contracts['timePolls.close'],
    { preHandler: writing },
    async (request, { params: { pollId } }) => {
      assertPerson(request);
      const { workspaceId } = currentMembership(request);
      const actor = { ...auditActor(request), id: currentUser(request).id };
      await db.transaction(async (tx) =>
        closePoll(tx, actor, await managed(tx, request, pollId), new Date()),
      );
      await told(workspaceId);
      return { poll: await pollView(db, workspaceId, pollId, viewerOf(request)) };
    },
  );

  serve(
    app,
    contracts['timePolls.delete'],
    { preHandler: writing },
    async (request, { params: { pollId } }) => {
      assertPerson(request);
      const actor = { ...auditActor(request), id: currentUser(request).id };
      await db.transaction(async (tx) => deletePoll(tx, actor, await managed(tx, request, pollId)));
      await told(currentMembership(request).workspaceId);
      return undefined;
    },
  );
}
