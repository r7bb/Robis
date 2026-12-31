import { type Database, publishEvent, type Tx } from '@robis/database';
import { can, contracts, SURVEY_WRITES_PER_MINUTE, seatToday } from '@robis/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
  requirePicture,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { mySurveys } from '../surveys/mine.ts';
import { assertSees, listSurveys, settleDue, surveyIn, surveyView } from '../surveys/store.ts';
import { answerSurvey, closeSurvey, createSurvey, remindSurvey } from '../surveys/write.ts';

/** Your day asks on load and now and then after: far more than a person reads. */
const MY_SURVEY_READS_PER_MINUTE = 30;

type Opts = { db: Database };

/** The caller as the trail names them, with their id. */
const actorOf = (request: FastifyRequest) => ({
  ...auditActor(request),
  id: currentUser(request).id,
});

/** Who is reading, and whether they may manage surveys (owners and admins). */
function viewerOf(request: FastifyRequest) {
  const { role } = currentMembership(request);
  return { id: currentUser(request).id, manages: can(role, 'survey:manage') };
}

/**
 * Surveys, for every workspace: owners and admins open them (`survey:manage`),
 * remind those who have not answered and close them; each member asked
 * answers once (`survey:answer`). Guests and agents hold neither, and are
 * refused. A survey the caller is not asked and may not manage, or one of
 * another workspace, is not found. Each read first closes any survey past
 * its closing day; each change tells open pages, which read again.
 */
export async function surveyRoutes(app: FastifyInstance, { db }: Opts) {
  const reading = [requireAuth, requireMembership(db, 'survey:answer')];
  const writesLimited = rateLimit({
    name: 'surveys',
    limit: SURVEY_WRITES_PER_MINUTE,
    windowMs: 60_000,
  });
  const answering = [requireAuth, requireMembership(db, 'survey:answer'), writesLimited];
  const managing = [requireAuth, requireMembership(db, 'survey:manage'), writesLimited];

  const changed = (workspaceId: string) =>
    publishEvent(db, { type: 'surveys.changed', workspaceId, actorId: null });

  /** The survey as the caller now reads it, once any past its day is closed. */
  const view = async (request: FastifyRequest, surveyId: string) => {
    const { workspaceId } = currentMembership(request);
    await settleDue(db, workspaceId, seatToday());
    return {
      survey: await surveyView(db, await surveyIn(db, workspaceId, surveyId), viewerOf(request)),
    };
  };

  /** Make a change to one survey, held; tell open pages; answer with the survey. */
  const change = async (
    request: FastifyRequest,
    surveyId: string,
    write: (
      tx: Tx,
      at: { workspaceId: string; surveyId: string; today: string },
    ) => Promise<unknown>,
  ) => {
    const { workspaceId } = currentMembership(request);
    const today = seatToday();
    await settleDue(db, workspaceId, today);
    // Not found for someone it is not for, before anything else is said.
    await assertSees(db, await surveyIn(db, workspaceId, surveyId), viewerOf(request));
    await db.transaction((tx) => write(tx, { workspaceId, surveyId, today }));
    await changed(workspaceId);
    return view(request, surveyId);
  };

  serve(app, contracts['surveys.list'], { preHandler: reading }, async (request) => {
    const { workspaceId } = currentMembership(request);
    await settleDue(db, workspaceId, seatToday());
    const viewer = viewerOf(request);
    return { surveys: await listSurveys(db, workspaceId, viewer), canManage: viewer.manages };
  });

  serve(
    app,
    contracts['surveys.get'],
    { preHandler: reading },
    async (request, { params: { surveyId } }) => view(request, surveyId),
  );

  serve(app, contracts['surveys.create'], { preHandler: managing }, async (request, { body }) => {
    const { workspaceId } = currentMembership(request);
    const id = await db.transaction((tx) =>
      createSurvey(tx, actorOf(request), { workspaceId, input: body, today: seatToday() }),
    );
    await changed(workspaceId);
    return view(request, id);
  });

  serve(
    app,
    contracts['surveys.answer'],
    { preHandler: answering },
    async (request, { params: { surveyId }, body: { answers } }) =>
      change(request, surveyId, (tx, at) => answerSurvey(tx, actorOf(request), { ...at, answers })),
  );

  serve(
    app,
    contracts['surveys.remind'],
    { preHandler: managing },
    async (request, { params: { surveyId } }) =>
      change(request, surveyId, (tx, at) =>
        remindSurvey(tx, actorOf(request), { ...at, now: new Date() }),
      ),
  );

  serve(
    app,
    contracts['surveys.close'],
    { preHandler: managing },
    async (request, { params: { surveyId } }) =>
      change(request, surveyId, (tx, at) => closeSurvey(tx, actorOf(request), at)),
  );

  serve(
    app,
    contracts['surveys.mine'],
    {
      preHandler: [
        requireAuth,
        requirePicture,
        rateLimit({ name: 'my-surveys', limit: MY_SURVEY_READS_PER_MINUTE, windowMs: 60_000 }),
      ],
    },
    async (request) => {
      const user = currentUser(request);
      if (user.kind === 'agent') return { surveys: [] };
      return { surveys: await mySurveys(db, user, seatToday()) };
    },
  );
}
