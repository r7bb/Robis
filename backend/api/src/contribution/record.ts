import { auditEvents, type ChainRange, type Executor, type Tx } from '@robis/database';
import { CONTRIBUTION_CATEGORIES, type ContributionCategory, tenRule } from '@robis/shared';
import { and, desc, eq, lte, sql } from 'drizzle-orm';
import { filedOf, finishedOf, reviewsOf, unblockedOf } from './issue-sources.ts';
import { type Asked, type Item, within } from './items.ts';
import {
  answersOf,
  decisionsOf,
  documentsOf,
  meetingNotesOf,
  meetingsOf,
  timeOf,
} from './other-sources.ts';

/**
 * One person's contribution record (C2): every category worked out from the
 * audit trail and the tables Robis keeps, the ten rule applied, nothing
 * stored. Categories stand alone: nothing here adds, weighs or ranks them.
 */

type Total = { inserted: number; removed: number; minutes: number };

/** Characters written, or minutes logged, over every event: for the two that have them. */
function totalOf(category: ContributionCategory, items: readonly Item[]): Total | null {
  if (category !== 'documents' && category !== 'time') return null;
  return items.reduce<Total>(
    (sum, item) => ({
      inserted: sum.inserted + (item.written?.inserted ?? 0),
      removed: sum.removed + (item.written?.removed ?? 0),
      minutes: sum.minutes + (item.minutes ?? 0),
    }),
    { inserted: 0, removed: 0, minutes: 0 },
  );
}

/** One category as the record gives it: newest first, then the ten rule. */
function categoryOf(category: ContributionCategory, items: readonly Item[], partial: boolean) {
  const newestFirst = [...items].sort((a, b) => b.at.getTime() - a.at.getTime());
  const ruled = tenRule(newestFirst);
  return {
    category,
    ...ruled,
    partial,
    total: ruled.count === null ? null : totalOf(category, newestFirst),
  };
}

/**
 * Every category of one person's record, in the record's order. Read in
 * one repeatable read transaction the caller opens, so every category comes
 * from the same moment.
 */
export async function contributionCategories(db: Tx, asked: Asked) {
  const [finished, filed, reviews, documents, decisions, answers, meetings, meetingNotes, time] =
    await Promise.all([
      finishedOf(db, asked),
      filedOf(db, asked),
      reviewsOf(db, asked),
      documentsOf(db, asked),
      decisionsOf(db, asked),
      answersOf(db, asked),
      meetingsOf(db, asked),
      meetingNotesOf(db, asked),
      timeOf(db, asked),
    ]);
  const unblocked = await unblockedOf(db, asked, finished);
  const lists: Record<ContributionCategory, Item[]> = {
    finished,
    filed,
    reviews,
    unblocked,
    documents: documents.items,
    decisions,
    answers,
    meetings,
    meetingNotes,
    time,
  };
  return CONTRIBUTION_CATEGORIES.map((category) =>
    categoryOf(category, lists[category], category === 'documents' && documents.partial),
  );
}

/** The newest event in the workspace's chain, or null for an empty trail. */
export async function chainHead(db: Executor, workspaceId: string) {
  const [head] = await db
    .select({ seq: auditEvents.seq, hash: auditEvents.hash })
    .from(auditEvents)
    .where(eq(auditEvents.workspaceId, workspaceId))
    .orderBy(desc(auditEvents.seq))
    .limit(1);
  return head ?? null;
}

/**
 * The stretch of the chain recorded in the period, up to `headSeq`: the
 * events a record over the period was built from, and the hash its last
 * one has. Null when nothing was recorded in it.
 */
export async function periodRange(
  db: Executor,
  asked: Asked,
  headSeq: number,
): Promise<ChainRange | null> {
  const [span] = await db
    .select({
      fromSeq: sql<string | null>`min(${auditEvents.seq})::bigint`,
      toSeq: sql<string | null>`max(${auditEvents.seq})::bigint`,
    })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.workspaceId, asked.workspaceId),
        within(auditEvents.createdAt, asked),
        lte(auditEvents.seq, headSeq),
      ),
    );
  if (!span?.fromSeq || !span.toSeq) return null;
  const toSeq = Number(span.toSeq);
  const [last] = await db
    .select({ hash: auditEvents.hash })
    .from(auditEvents)
    .where(and(eq(auditEvents.workspaceId, asked.workspaceId), eq(auditEvents.seq, toSeq)));
  return last ? { fromSeq: Number(span.fromSeq), toSeq, toHash: last.hash } : null;
}
