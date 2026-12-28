import {
  cycles,
  type Database,
  type Executor,
  milestones,
  publishEvent,
  recordAudit,
  retroCards,
  retros,
  retroVotes,
} from '@robis/database';
import {
  contracts,
  createIssueSchema,
  isUuid,
  mayActOnRetro,
  RETRO_CARDS_MAX,
  RETRO_WRITES_PER_MINUTE,
  type RetroAction,
  type RetroSubjectKind,
  retroDecisionTitle,
  retroIssueTitle,
} from '@robis/shared';
import { and, count, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { isObserverSeat } from '../course/store.ts';
import { proposeDecision } from '../decisions/write.ts';
import { ApiError } from '../errors.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import {
  type RetroReader,
  type RetroRow,
  retroDetail,
  retroIn,
  retrosOfBoard,
} from '../retros/store.ts';
import { fileIssue } from './issues.ts';
import { loadProject } from './projects.ts';
import { goesToTriage } from './triage-rules.ts';

/**
 * Retrospectives (see `retros.ts` in the contracts for who may do what).
 * Every route reads the workspace (`issue:read`) and then asks
 * `mayActOnRetro`, so a guest reads and an observer is refused alike
 * everywhere; a write to a closed one is a 409, not a 403. Cards become
 * issues through `fileIssue` and decisions through `proposeDecision`, the
 * paths every other issue and decision takes, in the same transaction as
 * the card's link to them.
 */

/** The reader as `mayActOnRetro` sees them. */
async function readerOf(db: Executor, request: FastifyRequest): Promise<RetroReader> {
  const user = currentUser(request);
  const { workspaceId, role } = currentMembership(request);
  const agent = user.kind === 'agent';
  const observer = role === 'GUEST' && !agent && (await isObserverSeat(db, workspaceId, user.id));
  return { id: user.id, actor: { role, agent, observer } };
}

/** Refused unless the reader may: a 409 when only its being closed stands in the way. */
function demand(reader: RetroReader, closed: boolean, action: RetroAction) {
  if (mayActOnRetro(reader.actor, closed, action)) return;
  if (closed && mayActOnRetro(reader.actor, false, action)) {
    throw ApiError.conflict('This retrospective is closed', 'retro_closed');
  }
  throw ApiError.forbidden(
    reader.actor.observer
      ? 'A retrospective is the team’s own'
      : 'You cannot do that in this retrospective',
  );
}

/** The cycle's or milestone's name, if it is on this board; a 404 otherwise. */
async function subjectName(
  db: Executor,
  workspaceId: string,
  projectId: string,
  subject: { subjectKind: RetroSubjectKind; subjectId: string },
): Promise<string> {
  const table = subject.subjectKind === 'cycle' ? cycles : milestones;
  const [row] = await db
    .select({ name: table.name })
    .from(table)
    .where(
      and(
        eq(table.id, subject.subjectId),
        eq(table.workspaceId, workspaceId),
        eq(table.projectId, projectId),
      ),
    );
  if (!row) {
    throw ApiError.notFound(
      subject.subjectKind === 'cycle' ? 'Cycle not found' : 'Milestone not found',
    );
  }
  return row.name;
}

/** A card on this retrospective, its row locked when asked. */
async function cardIn(db: Executor, retro: RetroRow, cardId: string, lock = false) {
  if (!isUuid(cardId)) throw ApiError.notFound('Card not found');
  const query = db
    .select()
    .from(retroCards)
    .where(
      and(
        eq(retroCards.id, cardId),
        eq(retroCards.retroId, retro.id),
        eq(retroCards.workspaceId, retro.workspaceId),
      ),
    );
  const [card] = lock ? await query.for('update') : await query;
  if (!card) throw ApiError.notFound('Card not found');
  return card;
}

/** Who an audit entry is about. Each payload names the board, so a private one's entries stay its people's. */
const about = (retro: Pick<RetroRow, 'id' | 'workspaceId' | 'projectId'>) => ({
  workspaceId: retro.workspaceId,
  entityType: 'retro',
  entityId: retro.id,
});

export async function retroRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const writes = rateLimit({ name: 'retros', limit: RETRO_WRITES_PER_MINUTE, windowMs: 60_000 });
  const reading = [requireAuth, requireMembership(db, 'issue:read')];
  const writing = [...reading, writes];

  /** Everyone on the board hears it: an open retrospective and the board's list read again. */
  const tell = (request: FastifyRequest, retro: Pick<RetroRow, 'id' | 'projectId'>) =>
    publishEvent(db, {
      type: 'retro.changed',
      workspaceId: currentMembership(request).workspaceId,
      projectId: retro.projectId,
      retroId: retro.id,
      actorId: currentUser(request).id,
    });

  /** The retrospective as the reader sees it now. */
  const answer = (request: FastifyRequest, reader: RetroReader, retroId: string) =>
    retroDetail(db, currentMembership(request).workspaceId, retroId, reader);

  serve(app, contracts['retros.list'], { preHandler: reading }, async (request, { params }) => {
    const reader = await readerOf(db, request);
    demand(reader, false, 'read');
    const { workspaceId } = currentMembership(request);
    const project = await loadProject(db, workspaceId, params.projectId, reader.id);
    return { retros: await retrosOfBoard(db, workspaceId, project.id) };
  });

  serve(
    app,
    contracts['retros.create'],
    { preHandler: writing },
    async (request, { params, body }) => {
      const reader = await readerOf(db, request);
      demand(reader, false, 'write');
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, params.projectId, reader.id);
      const name = await subjectName(db, workspaceId, project.id, body);
      const retro = await db.transaction(async (tx) => {
        const [made] = await tx
          .insert(retros)
          .values({
            workspaceId,
            projectId: project.id,
            cycleId: body.subjectKind === 'cycle' ? body.subjectId : null,
            milestoneId: body.subjectKind === 'milestone' ? body.subjectId : null,
            createdBy: reader.id,
          })
          .onConflictDoNothing()
          .returning();
        if (!made) {
          throw ApiError.conflict('This already has a retrospective', 'retro_exists');
        }
        await recordAudit(tx, auditActor(request), {
          ...about(made),
          eventType: 'retro.started',
          payload: { projectId: project.id, kind: body.subjectKind, name },
        });
        return made;
      });
      await tell(request, retro);
      return answer(request, reader, retro.id);
    },
  );

  serve(app, contracts['retros.get'], { preHandler: reading }, async (request, { params }) => {
    const reader = await readerOf(db, request);
    const retro = await retroIn(
      db,
      currentMembership(request).workspaceId,
      params.retroId,
      reader.id,
    );
    demand(reader, retro.closedAt !== null, 'read');
    return answer(request, reader, retro.id);
  });

  serve(
    app,
    contracts['retros.addCard'],
    { preHandler: writing },
    async (request, { params, body }) => {
      const reader = await readerOf(db, request);
      const { workspaceId } = currentMembership(request);
      const retro = await db.transaction(async (tx) => {
        // Held for the insert, so two cards added at once cannot both pass the
        // count; closing waits for it, and +1s (which share the row) too, briefly.
        const row = await retroIn(tx, workspaceId, params.retroId, reader.id, { lock: 'update' });
        demand(reader, row.closedAt !== null, 'write');
        const [{ n } = { n: 0 }] = await tx
          .select({ n: count() })
          .from(retroCards)
          .where(and(eq(retroCards.workspaceId, workspaceId), eq(retroCards.retroId, row.id)));
        if (n >= RETRO_CARDS_MAX) {
          throw ApiError.conflict(
            `A retrospective holds at most ${RETRO_CARDS_MAX} cards`,
            'too_many',
          );
        }
        await tx.insert(retroCards).values({
          workspaceId,
          retroId: row.id,
          column: body.column,
          body: body.body,
          authorId: reader.id,
        });
        return row;
      });
      await tell(request, retro);
      return answer(request, reader, retro.id);
    },
  );

  serve(
    app,
    contracts['retros.vote'],
    { preHandler: writing },
    async (request, { params, body }) => {
      const reader = await readerOf(db, request);
      const { workspaceId } = currentMembership(request);
      const retro = await db.transaction(async (tx) => {
        const row = await retroIn(tx, workspaceId, params.retroId, reader.id, { lock: 'share' });
        demand(reader, row.closedAt !== null, 'write');
        const card = await cardIn(tx, row, params.cardId);
        if (body.voted) {
          // Once per person: a second +1 is the first.
          await tx
            .insert(retroVotes)
            .values({ cardId: card.id, userId: reader.id, workspaceId })
            .onConflictDoNothing();
        } else {
          await tx
            .delete(retroVotes)
            .where(
              and(
                eq(retroVotes.cardId, card.id),
                eq(retroVotes.userId, reader.id),
                eq(retroVotes.workspaceId, workspaceId),
              ),
            );
        }
        return row;
      });
      await tell(request, retro);
      return answer(request, reader, retro.id);
    },
  );

  serve(
    app,
    contracts['retros.cardToIssue'],
    { preHandler: writing },
    async (request, { params }) => {
      const reader = await readerOf(db, request);
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      const { retro, issueId } = await db.transaction(async (tx) => {
        const row = await retroIn(tx, workspaceId, params.retroId, reader.id, { lock: 'share' });
        demand(reader, row.closedAt !== null, 'make_issue');
        const card = await cardIn(tx, row, params.cardId, true);
        if (card.issueId) throw ApiError.conflict('This card is an issue already', 'card_made');
        const project = await loadProject(tx, workspaceId, row.projectId, reader.id);
        const title = retroIssueTitle(card.body);
        const input = createIssueSchema.parse({
          title,
          // Its whole words, when the title had to be cut.
          ...(title === card.body ? {} : { description: card.body }),
        });
        const filed = await fileIssue(tx, auditActor(request), {
          user,
          workspaceId,
          projectId: project.id,
          input,
          toTriage: goesToTriage(project, {
            kind: user.kind,
            viaToken: Boolean(request.personalToken || request.agentToken),
            asked: false,
          }),
        });
        await tx
          .update(retroCards)
          .set({ issueId: filed.id })
          .where(and(eq(retroCards.id, card.id), eq(retroCards.workspaceId, workspaceId)));
        await recordAudit(tx, auditActor(request), {
          ...about(row),
          eventType: 'retro.card_to_issue',
          payload: { projectId: row.projectId, issueId: filed.id, key: filed.key },
        });
        return { retro: row, issueId: filed.id };
      });
      await publishEvent(db, {
        type: 'issue.created',
        workspaceId,
        projectId: retro.projectId,
        issueId,
        actorId: user.id,
      });
      await tell(request, retro);
      return answer(request, reader, retro.id);
    },
  );

  serve(
    app,
    contracts['retros.cardToDecision'],
    { preHandler: writing },
    async (request, { params }) => {
      const reader = await readerOf(db, request);
      const { workspaceId, role } = currentMembership(request);
      const retro = await db.transaction(async (tx) => {
        const row = await retroIn(tx, workspaceId, params.retroId, reader.id, { lock: 'share' });
        demand(reader, row.closedAt !== null, 'make_decision');
        const card = await cardIn(tx, row, params.cardId, true);
        if (card.decisionId) {
          throw ApiError.conflict('This card is a decision already', 'card_made');
        }
        const writer = {
          actor: auditActor(request),
          reader: { id: reader.id, role, agent: reader.actor.agent },
          agent: reader.actor.agent,
        };
        const decisionId = await proposeDecision(tx, workspaceId, writer, {
          title: retroDecisionTitle(card.body),
          statement: card.body,
          ownerId: reader.id,
          projectId: row.projectId,
        });
        await tx
          .update(retroCards)
          .set({ decisionId })
          .where(and(eq(retroCards.id, card.id), eq(retroCards.workspaceId, workspaceId)));
        await recordAudit(tx, auditActor(request), {
          ...about(row),
          eventType: 'retro.card_to_decision',
          payload: { projectId: row.projectId, decisionId },
        });
        return row;
      });
      await tell(request, retro);
      return answer(request, reader, retro.id);
    },
  );

  serve(app, contracts['retros.close'], { preHandler: writing }, async (request, { params }) => {
    const reader = await readerOf(db, request);
    const { workspaceId } = currentMembership(request);
    const retro = await db.transaction(async (tx) => {
      const row = await retroIn(tx, workspaceId, params.retroId, reader.id, { lock: 'update' });
      demand(reader, row.closedAt !== null, 'close');
      await tx
        .update(retros)
        .set({ closedAt: new Date(), closedBy: reader.id })
        .where(and(eq(retros.id, row.id), eq(retros.workspaceId, workspaceId)));
      await recordAudit(tx, auditActor(request), {
        ...about(row),
        eventType: 'retro.closed',
        payload: { projectId: row.projectId },
      });
      return row;
    });
    await tell(request, retro);
    return answer(request, reader, retro.id);
  });
}
