import {
  type Database,
  type Executor,
  projectUpdateDrafts,
  projectUpdates,
  recordAudit,
} from '@robis/database';
import { contracts, isUuid } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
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
import { boardActivity, readDraft, writeDraft } from '../update-drafts/store.ts';
import { loadProject } from './projects.ts';

const HOUR_MS = 3_600_000;
/** Drafts asked for or discarded by one person in an hour. */
const DRAFTS_PER_HOUR = 30;
/** As `project-updates`: an approval posts an update, and counts as one. */
const UPDATES_PER_HOUR = 20;
/** Reads of a board's waiting draft by one person in a minute, as other reads here. */
const READS_PER_MINUTE = 120;
const DAY_MS = 86_400_000;

/**
 * The day a draft is written to: the caller's own today, as their zone
 * has it, which is never more than a day from the server's; anything
 * further is refused, so a draft cannot be written for a week long past or
 * yet to come. Without one, the server's.
 */
function draftDay(asked: string | undefined, now: Date): string {
  const server = now.toISOString().slice(0, 10);
  if (asked === undefined) return server;
  const apart = Math.abs(Date.parse(`${asked}T00:00:00Z`) - Date.parse(`${server}T00:00:00Z`));
  if (!(apart <= DAY_MS)) {
    throw ApiError.badRequest('Today must be within a day of the server’s date', 'bad_today');
  }
  return asked;
}

/** A board's waiting draft by its id, locked for a decision, or not found. */
async function waitingDraft(tx: Executor, workspaceId: string, draftId: string) {
  if (!isUuid(draftId)) throw ApiError.notFound('Draft not found');
  const [row] = await tx
    .select({ id: projectUpdateDrafts.id, projectId: projectUpdateDrafts.projectId })
    .from(projectUpdateDrafts)
    .where(
      and(
        eq(projectUpdateDrafts.id, draftId),
        eq(projectUpdateDrafts.workspaceId, workspaceId),
        eq(projectUpdateDrafts.status, 'pending'),
      ),
    )
    .for('update');
  if (!row) throw ApiError.notFound('Draft not found');
  return row;
}

/**
 * Weekly status drafts: read, asked for, approved and discarded only by
 * those who may write updates, as a draft is an update not yet posted.
 * Approving posts it as an ordinary update, by the approver, and keeps the
 * draft as approved, so the update can say who approved it.
 */
export async function updateDraftRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const writers = [requireAuth, requireMembership(db, 'issue:update')];
  const draftLimit = rateLimit({
    name: 'update-drafts',
    limit: DRAFTS_PER_HOUR,
    windowMs: HOUR_MS,
  });
  const postLimit = rateLimit({
    name: 'project-updates',
    limit: UPDATES_PER_HOUR,
    windowMs: HOUR_MS,
  });
  const readLimit = rateLimit({
    name: 'update-draft-reads',
    limit: READS_PER_MINUTE,
    windowMs: 60_000,
  });

  serve(
    app,
    contracts['updateDrafts.current'],
    { preHandler: [...writers, readLimit] },
    async (request, { params: { projectId } }) => {
      const project = await loadProject(db, currentMembership(request).workspaceId, projectId);
      const [waiting] = await db
        .select({ id: projectUpdateDrafts.id })
        .from(projectUpdateDrafts)
        .where(
          and(
            eq(projectUpdateDrafts.projectId, project.id),
            eq(projectUpdateDrafts.status, 'pending'),
          ),
        );
      return { draft: waiting ? await readDraft(db, waiting.id) : null };
    },
  );

  serve(
    app,
    contracts['updateDrafts.prepare'],
    { preHandler: [...writers, draftLimit] },
    async (request, { params: { projectId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId);
      if (project.archived) throw ApiError.conflict('This board is archived');
      const now = new Date();
      const today = draftDay(body.today, now);
      const weeks = await boardActivity(db, workspaceId, { today, now, projectId: project.id });
      const activity = weeks.get(project.id);
      if (!activity) throw ApiError.notFound('Project not found');
      const id = await writeDraft(db, {
        workspaceId,
        projectId: project.id,
        weekEndsOn: today,
        activity,
        actor: auditActor(request),
      });
      const draft = id ? await readDraft(db, id) : null;
      if (!draft) throw ApiError.conflict('The draft changed as it was written; try again');
      return { draft };
    },
  );

  serve(
    app,
    contracts['updateDrafts.approve'],
    { preHandler: [...writers, postLimit] },
    async (request, { params: { draftId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const me = currentUser(request);
      const update = await db.transaction(async (tx) => {
        const draft = await waitingDraft(tx, workspaceId, draftId);
        // Archived since the draft was written: nothing is posted to it.
        const project = await loadProject(tx, workspaceId, draft.projectId);
        if (project.archived) throw ApiError.conflict('This board is archived');
        const [made] = await tx
          .insert(projectUpdates)
          .values({ workspaceId, projectId: draft.projectId, authorId: me.id, ...body })
          .returning();
        await tx
          .update(projectUpdateDrafts)
          .set({ status: 'approved', decidedBy: me.id, decidedAt: new Date(), updateId: made!.id })
          .where(eq(projectUpdateDrafts.id, draft.id));
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'project',
          entityId: draft.projectId,
          eventType: 'project.update_posted',
          payload: { health: body.health, length: body.body.length, draftId: draft.id },
        });
        return made!;
      });
      return { update: { ...update, authorName: me.name, approvedByName: me.name } };
    },
  );

  serve(
    app,
    contracts['updateDrafts.discard'],
    { preHandler: [...writers, draftLimit] },
    async (request, { params: { draftId } }) => {
      const { workspaceId } = currentMembership(request);
      const me = currentUser(request);
      await db.transaction(async (tx) => {
        const draft = await waitingDraft(tx, workspaceId, draftId);
        await tx
          .update(projectUpdateDrafts)
          .set({ status: 'discarded', decidedBy: me.id, decidedAt: new Date() })
          .where(eq(projectUpdateDrafts.id, draft.id));
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'project',
          entityId: draft.projectId,
          eventType: 'project.update_draft_discarded',
          payload: { draftId: draft.id },
        });
      });
      return undefined;
    },
  );
}
