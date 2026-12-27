import { auditEvents, type Database, issues, issueVisibleTo, users } from '@robis/database';
import { contracts, HISTORY_SHOWN, isUuid } from '@robis/shared';
import { and, desc, eq, or, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';

const text = (value: unknown) => (typeof value === 'string' ? value : null);
const whole = (value: unknown) => (Number.isInteger(value) ? (value as number) : null);
const names = (value: unknown) =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

/**
 * What a change's stored payload says it did: the columns of a move, the
 * fields of an edit, and why, for a move Robis made of its own.
 */
function readPayload(payload: string) {
  try {
    const parsed = JSON.parse(payload) as Record<string, unknown>;
    return {
      from: text(parsed.from),
      // A move between a board's own statuses in one category says which it is in.
      to: text(parsed.to) ?? text(parsed.category),
      state: text(parsed.state),
      fields: names(parsed.fields),
      reason: text(parsed.reason),
      afterDays: whole(parsed.afterDays),
      // One of its board's own fields set or cleared: which, of what kind, and to what in words.
      field: text(parsed.field),
      fieldKind: text(parsed.kind),
      value: text(parsed.value),
      // A change of type: what it is now, and what it was.
      type: text(parsed.type),
      fromType: text(parsed.fromType),
    };
  } catch {
    return {
      from: null,
      to: null,
      state: null,
      fields: [],
      reason: null,
      afterDays: null,
      field: null,
      fieldKind: null,
      value: null,
      type: null,
      fromType: null,
    };
  }
}

/**
 * An issue's history, for anyone who can read the issue: its own changes
 * and its comments', from the audit trail. Who and what changed, never the
 * words: no titles, no comment bodies, only field names and, for a move,
 * the columns either side.
 */
export async function issueHistoryRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  serve(
    app,
    contracts['issues.history'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params: { issueId } }) => {
      const { workspaceId } = currentMembership(request);
      if (!isUuid(issueId)) throw ApiError.notFound('Issue not found');
      const [issue] = await db
        .select({ id: issues.id })
        .from(issues)
        .where(
          and(
            eq(issues.id, issueId),
            eq(issues.workspaceId, workspaceId),
            issueVisibleTo(currentUser(request).id, issues.id),
          ),
        )
        .limit(1);
      if (!issue) throw ApiError.notFound('Issue not found');

      const rows = await db
        .select({
          seq: auditEvents.seq,
          at: auditEvents.createdAt,
          actorName: users.name,
          actorKind: auditEvents.actorKind,
          eventType: auditEvents.eventType,
          payload: auditEvents.payload,
        })
        .from(auditEvents)
        .leftJoin(users, eq(users.id, auditEvents.actorId))
        .where(
          and(
            eq(auditEvents.workspaceId, workspaceId),
            or(
              and(eq(auditEvents.entityType, 'issue'), eq(auditEvents.entityId, issue.id)),
              and(
                eq(auditEvents.entityType, 'comment'),
                sql`${auditEvents.payload}::jsonb ->> 'issueId' = ${issue.id}`,
              ),
            ),
          ),
        )
        .orderBy(desc(auditEvents.seq))
        .limit(HISTORY_SHOWN);

      return {
        changes: rows.map(({ payload, actorName, ...row }) => ({
          ...row,
          actorName: actorName ?? null,
          ...readPayload(payload),
        })),
      };
    },
  );
}
