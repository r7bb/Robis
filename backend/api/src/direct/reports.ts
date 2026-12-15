import {
  type Database,
  directMessages,
  directReports,
  type ReportedMessage,
  recordAudit,
  users,
} from '@robis/database';
import { contracts, DIRECT_REPORT_CONTEXT_MAX, isUuid } from '@robis/shared';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { auditActor, currentMembership, currentUser, requireAuth } from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { loadDirectMessage, notThere, requireDirect } from './access.ts';

/** Reports an hour per person: someone reporting what happened, not a flood of them. */
const REPORTS_PER_HOUR = 10;
/** The queue shows this many, open ones first. */
const REPORTS_LISTED = 100;

const reporter = alias(users, 'reporter');
const reported = alias(users, 'reported');
const resolver = alias(users, 'resolver');

/**
 * Reports: the one way an admin reads a direct message's words, and only
 * those a participant chose to show. The reporter sends a copy of someone
 * else's message, and of up to five just before it that they tick; the
 * admins' queue reads the copies, never the conversation. The trail says a
 * report was made and resolved, with neither words nor names.
 */

/** The messages just before `messageId` in its conversation that may go along with it. */
async function contextBefore(db: Database, conversationId: string, messageId: string) {
  return db
    .select({ id: directMessages.id })
    .from(directMessages)
    .where(
      and(
        eq(directMessages.conversationId, conversationId),
        sql`(${directMessages.createdAt}, ${directMessages.id}) < (
          select created_at, id from direct_messages where id = ${messageId}::uuid
        )`,
      ),
    )
    .orderBy(desc(directMessages.createdAt), desc(directMessages.id))
    .limit(DIRECT_REPORT_CONTEXT_MAX);
}

/** The copies a report keeps, oldest first. */
async function copiesOf(db: Database, ids: readonly string[], reportedId: string) {
  const rows = await db
    .select({
      id: directMessages.id,
      authorId: directMessages.authorId,
      authorName: users.name,
      body: directMessages.body,
      createdAt: directMessages.createdAt,
      imageKey: directMessages.imageKey,
    })
    .from(directMessages)
    .innerJoin(users, eq(users.id, directMessages.authorId))
    .where(inArray(directMessages.id, [...ids]))
    .orderBy(directMessages.createdAt, directMessages.id);
  return rows.map(
    (row): ReportedMessage => ({
      authorId: row.authorId,
      authorName: row.authorName,
      body: row.body,
      createdAt: row.createdAt.toISOString(),
      picture: row.imageKey !== null,
      reported: row.id === reportedId,
    }),
  );
}

/** Reports as the queue shows them, open first, then the latest. */
async function reportsIn(db: Database, workspaceId: string, only?: string) {
  const rows = await db
    .select({
      id: directReports.id,
      createdAt: directReports.createdAt,
      reporterName: reporter.name,
      reportedUserId: directReports.reportedUserId,
      reportedName: reported.name,
      note: directReports.note,
      messages: directReports.messages,
      resolvedAt: directReports.resolvedAt,
      resolvedByName: resolver.name,
    })
    .from(directReports)
    .innerJoin(reported, eq(reported.id, directReports.reportedUserId))
    .leftJoin(reporter, eq(reporter.id, directReports.reporterId))
    .leftJoin(resolver, eq(resolver.id, directReports.resolvedBy))
    .where(
      and(
        eq(directReports.workspaceId, workspaceId),
        only ? eq(directReports.id, only) : undefined,
      ),
    )
    .orderBy(sql`${directReports.resolvedAt} is not null`, desc(directReports.createdAt))
    .limit(REPORTS_LISTED);
  return rows.map((row) => ({
    ...row,
    reporterName: row.reporterName ?? null,
    messages: row.messages.map(({ authorId: _, ...copy }) => copy),
  }));
}

export async function directReportRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const reportLimit = rateLimit({
    name: 'direct-reports',
    limit: REPORTS_PER_HOUR,
    windowMs: 3_600_000,
  });

  serve(
    app,
    contracts['direct.report'],
    { preHandler: [requireAuth, requireDirect(db, 'workspace:read'), reportLimit] },
    async (request, { params: { messageId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const me = currentUser(request).id;
      const message = await loadDirectMessage(db, workspaceId, me, messageId);
      if (message.authorId === me) {
        throw ApiError.badRequest('Report someone else’s message', 'direct_report_own');
      }
      const before = new Set(
        (await contextBefore(db, message.conversation.id, message.id)).map((row) => row.id),
      );
      const ticked = [...new Set(body.includeIds)];
      if (ticked.some((id) => !before.has(id))) {
        throw ApiError.badRequest(
          `Tick only the ${DIRECT_REPORT_CONTEXT_MAX} messages just before it`,
          'direct_report_context',
        );
      }
      const messages = await copiesOf(db, [message.id, ...ticked], message.id);
      const reportId = await db.transaction(async (tx) => {
        const [made] = await tx
          .insert(directReports)
          .values({
            workspaceId,
            reporterId: me,
            reportedUserId: message.authorId,
            messages,
            note: body.note || null,
          })
          .returning({ id: directReports.id });
        // That a report was made, and nothing of it: the queue holds the rest.
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'direct_report',
          entityId: made!.id,
          eventType: 'direct.report_created',
          payload: {},
        });
        return made!.id;
      });
      return { reportId };
    },
  );

  // The queue stays open with direct messages off, so reports made before can still be dealt with.
  serve(
    app,
    contracts['direct.reports'],
    { preHandler: [requireAuth, requireDirect(db, 'direct:reports', { whenOff: true })] },
    async (request) => {
      const { workspaceId } = currentMembership(request);
      return { reports: await reportsIn(db, workspaceId) };
    },
  );

  serve(
    app,
    contracts['direct.resolveReport'],
    { preHandler: [requireAuth, requireDirect(db, 'direct:reports', { whenOff: true })] },
    async (request, { params: { reportId } }) => {
      const { workspaceId } = currentMembership(request);
      if (!isUuid(reportId)) throw notThere();
      await db.transaction(async (tx) => {
        const [row] = await tx
          .update(directReports)
          .set({
            resolvedAt: sql`coalesce(${directReports.resolvedAt}, now())`,
            resolvedBy: sql`coalesce(${directReports.resolvedBy}, ${currentUser(request).id}::uuid)`,
          })
          .where(and(eq(directReports.id, reportId), eq(directReports.workspaceId, workspaceId)))
          .returning({ id: directReports.id });
        if (!row) throw notThere();
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'direct_report',
          entityId: row.id,
          eventType: 'direct.report_resolved',
          payload: {},
        });
      });
      const [report] = await reportsIn(db, workspaceId, reportId);
      if (!report) throw notThere();
      return { report };
    },
  );
}
