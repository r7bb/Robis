import {
  type Database,
  decisions,
  memberNow,
  notify,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { decisionKey, REVISIT_LATE_DAYS, revisitDayHasCome } from '@robis/shared';
import { log } from '@robis/telemetry/log';
import { and, eq, gte, inArray, lte } from 'drizzle-orm';

/** The job that tells owners their decisions' revisit days have come. */
export const DECISION_REVISIT_JOB = 'decisions.revisit';

const DAY_MS = 86_400_000;

type Due = {
  id: string;
  workspaceId: string;
  number: number;
  title: string;
  revisitOn: string;
  ownerId: string;
};

/** Tell the owner, once for that day: a revisit day moved later is told again. */
async function tellOwner(db: Database, decision: Due) {
  const key = decisionKey(decision.number);
  await notify(db, [
    {
      userId: decision.ownerId,
      workspaceId: decision.workspaceId,
      actorId: null,
      kind: 'decision_revisit',
      entityType: 'decision',
      entityId: decision.id,
      dedupeKey: `decision_revisit:${decision.id}:${decision.revisitOn}`,
      payload: {
        decisionId: decision.id,
        decisionKey: key,
        title: `${key} ${decision.title}`,
        revisitOn: decision.revisitOn,
      },
    },
  ]);
}

/**
 * On a decision's revisit day, from nine in the morning on its owner's own
 * clock (the local time they share, else their quiet hours' zone, else
 * UTC), the owner hears it is time to look at it again. Only decided and
 * proposed decisions (a replaced one has its replacement to look at),
 * owners who are people and still members, and no demo workspace. Each
 * hourly pass asks again and the dedupe key tells each owner once; one
 * that fails is logged and the rest still go.
 */
export async function runDecisionRevisitScan(db: Database, now: Date = new Date()) {
  const from = new Date(now.getTime() - (REVISIT_LATE_DAYS + 1) * DAY_MS)
    .toISOString()
    .slice(0, 10);
  const to = new Date(now.getTime() + DAY_MS).toISOString().slice(0, 10);
  const near = await db
    .select({
      id: decisions.id,
      workspaceId: decisions.workspaceId,
      number: decisions.number,
      title: decisions.title,
      revisitOn: decisions.revisitOn,
      ownerId: decisions.ownerId,
      localZone: users.localTimeZone,
      quietZone: users.quietZone,
    })
    .from(decisions)
    .innerJoin(
      workspaces,
      and(eq(workspaces.id, decisions.workspaceId), eq(workspaces.demo, false)),
    )
    .innerJoin(users, eq(users.id, decisions.ownerId))
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.userId, users.id),
        eq(workspaceMembers.workspaceId, decisions.workspaceId),
        memberNow(),
      ),
    )
    .where(
      and(
        gte(decisions.revisitOn, from),
        lte(decisions.revisitOn, to),
        inArray(decisions.status, ['proposed', 'decided']),
        eq(users.kind, 'human'),
      ),
    );

  for (const decision of near) {
    const zone = decision.localZone ?? decision.quietZone ?? 'UTC';
    if (!decision.revisitOn || !decision.ownerId) continue;
    if (!revisitDayHasCome(decision.revisitOn, zone, now)) continue;
    try {
      await tellOwner(db, {
        ...decision,
        revisitOn: decision.revisitOn,
        ownerId: decision.ownerId,
      });
    } catch (error) {
      log.error('decisions.revisit: one decision failed; the rest go on', {
        err: error,
        decisionId: decision.id,
      });
    }
  }
}
