import { type Database, type Tx, users } from '@robis/database';
import { contracts, isLocale, MOTION_WRITES_PER_MINUTE } from '@robis/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { minutesList, minutesOfMeeting, minutesView } from '../minutes/store.ts';
import { tellMinutesChanged } from '../minutes/tell.ts';
import {
  draftMinutes,
  type MinutesChanged,
  submitMinutes,
  withdrawMinutes,
} from '../minutes/write.ts';
import { isChair, meetingIn, type Viewer } from '../motions/store.ts';
import { requireSeats } from '../organization/store.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import type { ProofKeys } from '../proofs/signing.ts';
import { settleDueResolutions } from './resolutions.ts';

/**
 * Minutes of a meeting (organization mode, O5). Whoever may read the
 * meeting reads its minutes, with the check run again as they are read;
 * its chair (the organiser, or an admin; never a guest, an observer or an
 * agent, which the writes check) drafts and submits them, and may take
 * submitted minutes back to draft. A stranger
 * finds no workspace (404). Approval and correction are motions, in
 * `motions.ts`.
 */
export async function minutesRoutes(app: FastifyInstance, opts: { db: Database; keys: ProofKeys }) {
  const { db, keys } = opts;
  const limited = rateLimit({
    name: 'minutes',
    limit: MOTION_WRITES_PER_MINUTE,
    windowMs: 60_000,
  });
  // Only where organization mode offers them, as seats are (O8).
  const reading = [requireAuth, requireMembership(db, 'meeting:read'), requireSeats(db)];
  const writing = [...reading, limited];

  function viewerOf(request: FastifyRequest): Viewer {
    const user = currentUser(request);
    return { id: user.id, role: currentMembership(request).role, agent: user.kind === 'agent' };
  }

  /** A meeting's minutes as the asker sees them, and whether they chair it. */
  async function answerFor(request: FastifyRequest, meetingId: string) {
    const { workspaceId } = currentMembership(request);
    const meeting = await meetingIn(db, workspaceId, meetingId);
    const row = await minutesOfMeeting(db, workspaceId, meeting.id);
    return {
      minutes: row ? await minutesView(db, workspaceId, row, keys) : null,
      you: { mayDraft: isChair(meeting, viewerOf(request)) },
    };
  }

  /** Run a write, tell open pages, and answer with the minutes as they now stand. */
  async function write(request: FastifyRequest, step: (tx: Tx) => Promise<MinutesChanged>) {
    const { workspaceId } = currentMembership(request);
    const changed = await db.transaction(step);
    await tellMinutesChanged(db, changed, { workspaceId, actorId: currentUser(request).id });
    return answerFor(request, changed.meetingId);
  }

  /** The drafter's language, for the words Robis drafts. */
  async function localeOf(userId: string) {
    const [row] = await db.select({ locale: users.locale }).from(users).where(eq(users.id, userId));
    return isLocale(row?.locale) ? row.locale : 'en';
  }

  serve(
    app,
    contracts['minutes.get'],
    { preHandler: reading },
    async (request, { params: { meetingId } }) => answerFor(request, meetingId),
  );

  serve(
    app,
    contracts['minutes.draft'],
    { preHandler: writing },
    async (request, { params: { meetingId } }) => {
      const user = currentUser(request);
      const locale = await localeOf(user.id);
      // A resolution past its closing time lapses as it is read: so the draft lists it.
      await settleDueResolutions(db, currentMembership(request).workspaceId);
      return write(request, (tx) =>
        draftMinutes(
          tx,
          { ...auditActor(request), id: user.id },
          {
            workspaceId: currentMembership(request).workspaceId,
            viewer: viewerOf(request),
            user,
            meetingId,
            locale,
          },
        ),
      );
    },
  );

  /** The chair's steps on minutes they hold: submit them, or take them back to draft. */
  const chairSteps = [
    ['minutes.submit', submitMinutes],
    ['minutes.withdraw', withdrawMinutes],
  ] as const;
  for (const [name, step] of chairSteps) {
    serve(
      app,
      contracts[name],
      { preHandler: writing },
      async (request, { params: { minutesId } }) => {
        const user = currentUser(request);
        return write(request, (tx) =>
          step(
            tx,
            { ...auditActor(request), id: user.id },
            {
              workspaceId: currentMembership(request).workspaceId,
              viewer: viewerOf(request),
              minutesId,
            },
          ),
        );
      },
    );
  }

  serve(app, contracts['minutes.list'], { preHandler: reading }, async (request) => ({
    minutes: await minutesList(db, currentMembership(request).workspaceId),
  }));
}
