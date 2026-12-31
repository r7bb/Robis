import type { Database } from '@robis/database';
import { confirmationsCsv, contracts, DOCUMENT_CONFIRM_WRITES_PER_MINUTE } from '@robis/shared';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { myToConfirm } from '../document-confirmations/mine.ts';
import {
  actorOf,
  answer,
  assertManager,
  callerDocument,
  changed,
} from '../document-confirmations/requests.ts';
import { countedPeople, latestRound } from '../document-confirmations/store.ts';
import {
  askAgain,
  askToConfirm,
  closeRound,
  confirmRead,
  remindWaiting,
} from '../document-confirmations/write.ts';
import { ApiError } from '../errors.ts';
import { currentUser, requireAuth, requireMembership, requirePicture } from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/** Your day asks on load and now and then after: far more than a person reads. */
const MY_CONFIRM_READS_PER_MINUTE = 30;

type Opts = { db: Database };

/**
 * Read and confirm, for every workspace: whoever may edit a published
 * document (members, admins and owners; never an agent) asks people to
 * confirm they have read it, reminds those who have not, closes the round
 * or asks again once the text changed, and reads who has confirmed. Each
 * person asked confirms for themselves. A document the asker may not open
 * is not found (404), as is another workspace's.
 */
export async function documentConfirmationRoutes(app: FastifyInstance, opts: Opts) {
  serveReads(app, opts);
  serveAsks(app, opts);
  serveRoundChanges(app, opts);
}

const writesLimited = () =>
  rateLimit({
    name: 'document-confirmations',
    limit: DOCUMENT_CONFIRM_WRITES_PER_MINUTE,
    windowMs: 60_000,
  });

/** Your day's list, a document's round, and its CSV. */
function serveReads(app: FastifyInstance, { db }: Opts) {
  const mineLimited = rateLimit({
    name: 'my-document-confirmations',
    limit: MY_CONFIRM_READS_PER_MINUTE,
    windowMs: 60_000,
  });
  const reading = [requireAuth, requireMembership(db, 'project:read')];

  serve(
    app,
    contracts['documentConfirmations.mine'],
    { preHandler: [requireAuth, requirePicture, mineLimited] },
    async (request) => {
      const user = currentUser(request);
      if (user.kind === 'agent') return { documents: [] };
      return { documents: await myToConfirm(db, user) };
    },
  );

  serve(
    app,
    contracts['documentConfirmations.get'],
    { preHandler: reading },
    async (request, { params: { documentId } }) => answer(db, request, documentId),
  );

  serve(
    app,
    contracts['documentConfirmations.csv'],
    { preHandler: reading },
    async (request, { params: { documentId } }) => {
      assertManager(request);
      const document = await callerDocument(db, request, documentId);
      const round = await latestRound(db, document.workspaceId, document.id);
      if (!round) throw ApiError.notFound('Nobody has been asked to confirm this document');
      const people = await countedPeople(db, round, document.projectId);
      const day = round.createdAt.toISOString().slice(0, 10);
      return { fileName: `read-and-confirm-${day}.csv`, csv: confirmationsCsv(people) };
    },
  );
}

/** Asking, and asking again once the text changed: for whoever may manage rounds. */
function serveAsks(app: FastifyInstance, { db }: Opts) {
  const writing = [requireAuth, requireMembership(db, 'project:read'), writesLimited()];

  serve(
    app,
    contracts['documentConfirmations.ask'],
    { preHandler: writing },
    async (request, { params: { documentId }, body }) => {
      assertManager(request);
      return changed(db, request, documentId, (tx, at) =>
        askToConfirm(tx, actorOf(request), at, body),
      );
    },
  );

  serve(
    app,
    contracts['documentConfirmations.again'],
    { preHandler: writing },
    async (request, { params: { documentId }, body: { dueOn } }) => {
      assertManager(request);
      return changed(db, request, documentId, (tx, at) =>
        askAgain(tx, actorOf(request), at, dueOn),
      );
    },
  );
}

/** Confirming (a person asked), reminding and closing (whoever may manage it). */
function serveRoundChanges(app: FastifyInstance, { db }: Opts) {
  const writing = [requireAuth, requireMembership(db, 'project:read'), writesLimited()];

  serve(
    app,
    contracts['documentConfirmations.confirm'],
    { preHandler: writing },
    async (request, { params: { documentId } }) => {
      if (currentUser(request).kind === 'agent') {
        throw ApiError.forbidden('People confirm they have read a document, not agents');
      }
      return changed(db, request, documentId, (tx, at) => confirmRead(tx, actorOf(request), at));
    },
  );

  serve(
    app,
    contracts['documentConfirmations.remind'],
    { preHandler: writing },
    async (request, { params: { documentId } }) => {
      assertManager(request);
      return changed(db, request, documentId, (tx, at) =>
        remindWaiting(tx, actorOf(request), at, new Date()),
      );
    },
  );

  serve(
    app,
    contracts['documentConfirmations.close'],
    { preHandler: writing },
    async (request, { params: { documentId } }) => {
      assertManager(request);
      return changed(db, request, documentId, (tx, at) => closeRound(tx, actorOf(request), at));
    },
  );
}
