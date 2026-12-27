import { and, asc, eq, gte, lt, sql } from 'drizzle-orm';
import * as Y from 'yjs';
import type { Executor } from './index.ts';
import { documentAuthorCounts, documents, documentUpdates } from './schema.ts';

/**
 * Who wrote how much of a document (contribution records, C1).
 *
 * The live gateway stores each batch of edits with the person who typed it
 * (`document_updates.author_id`). Compaction folds the log into the snapshot
 * and would lose that, so as it folds, it counts what each update put into
 * the document's text and took out of it, per person and per day, into
 * `document_author_counts`. The counts are characters as the editor counts
 * them (UTF-16 units), from the edits alone: nothing reads what was written.
 */

/** One stored update, with who wrote it and when it was stored. */
export type AuthoredUpdate = {
  update: Uint8Array;
  authorId: string | null;
  createdAt: Date;
};

/** What one person put in and took out of one document on one day (UTC). */
export type AuthorDay = {
  userId: string;
  day: string;
  inserted: number;
  removed: number;
};

/** Apply one update to `doc`, returning the characters it inserted and removed. */
function applyCounted(doc: Y.Doc, update: Uint8Array): { inserted: number; removed: number } {
  const text = doc.getText('content');
  let inserted = 0;
  let removed = 0;
  const observe = (event: Y.YTextEvent) => {
    for (const op of event.delta) {
      if (typeof op.insert === 'string') inserted += op.insert.length;
      else if (op.insert !== undefined) inserted += 1;
      if (op.delete) removed += op.delete;
    }
  };
  text.observe(observe);
  try {
    Y.applyUpdate(doc, update);
  } finally {
    text.unobserve(observe);
  }
  return { inserted, removed };
}

/** The UTC day an update was stored on, as `YYYY-MM-DD`. */
function dayOf(at: Date): string {
  return at.toISOString().slice(0, 10);
}

/**
 * Apply `updates` to `doc` in order (the snapshot already in it), and count
 * per person and day what each changed. An update with no author (an agent
 * run from the server, or an edit from before authors were kept) still
 * moves the document but is counted for nobody; one that changes nothing,
 * such as an update already in the snapshot, counts nothing.
 */
export function authorCounts(doc: Y.Doc, updates: readonly AuthoredUpdate[]): AuthorDay[] {
  const totals = new Map<string, AuthorDay>();
  for (const { update, authorId, createdAt } of updates) {
    const { inserted, removed } = applyCounted(doc, update);
    if (!authorId || (inserted === 0 && removed === 0)) continue;
    const day = dayOf(createdAt);
    const key = `${authorId}|${day}`;
    const was = totals.get(key) ?? { userId: authorId, day, inserted: 0, removed: 0 };
    totals.set(key, {
      ...was,
      inserted: was.inserted + inserted,
      removed: was.removed + removed,
    });
  }
  return [...totals.values()];
}

/** Add counts to what is kept for a document, day by day. */
export async function foldAuthorCounts(
  db: Executor,
  workspaceId: string,
  documentId: string,
  counts: readonly AuthorDay[],
): Promise<void> {
  if (counts.length === 0) return;
  await db
    .insert(documentAuthorCounts)
    .values(counts.map((count) => ({ workspaceId, documentId, ...count })))
    .onConflictDoUpdate({
      target: [
        documentAuthorCounts.documentId,
        documentAuthorCounts.userId,
        documentAuthorCounts.day,
      ],
      set: {
        inserted: sql`${documentAuthorCounts.inserted} + excluded.inserted`,
        removed: sql`${documentAuthorCounts.removed} + excluded.removed`,
      },
    });
}

/**
 * The counts of a document's updates not yet folded by compaction, worked
 * out without storing anything: its snapshot plus the log, replayed. At
 * most `COMPACT_THRESHOLD` updates, so a bounded amount of work.
 */
export async function pendingAuthorCounts(db: Executor, documentId: string): Promise<AuthorDay[]> {
  const [row] = await db
    .select({ snapshot: documents.snapshot })
    .from(documents)
    .where(eq(documents.id, documentId))
    .limit(1);
  if (!row) return [];
  const pending = await db
    .select({
      update: documentUpdates.update,
      authorId: documentUpdates.authorId,
      createdAt: documentUpdates.createdAt,
    })
    .from(documentUpdates)
    .where(eq(documentUpdates.documentId, documentId))
    .orderBy(asc(documentUpdates.seq));
  if (!pending.some((update) => update.authorId !== null)) return [];
  const doc = new Y.Doc();
  if (row.snapshot) Y.applyUpdate(doc, row.snapshot);
  return authorCounts(doc, pending);
}

/** A document a person wrote in over a period, and how much. */
export type WritingInPeriod = {
  documentId: string;
  inserted: number;
  removed: number;
  /** The last day in the period they wrote in it (UTC). */
  lastDay: string;
};

/**
 * What one person wrote in a workspace's documents between two instants:
 * the folded counts by day, plus the log not yet folded. Days are whole UTC
 * days, so the edges are as fine as a day.
 */
export async function writingInPeriod(
  db: Executor,
  workspaceId: string,
  userId: string,
  from: Date,
  to: Date,
): Promise<WritingInPeriod[]> {
  const [folded, unfolded] = await Promise.all([
    db
      .select({
        documentId: documentAuthorCounts.documentId,
        day: documentAuthorCounts.day,
        inserted: documentAuthorCounts.inserted,
        removed: documentAuthorCounts.removed,
      })
      .from(documentAuthorCounts)
      .where(
        and(
          eq(documentAuthorCounts.workspaceId, workspaceId),
          eq(documentAuthorCounts.userId, userId),
          gte(documentAuthorCounts.day, dayOf(from)),
          lt(documentAuthorCounts.day, dayOf(to)),
        ),
      ),
    // Documents with edits of theirs still in the log in the period.
    db
      .selectDistinct({ documentId: documentUpdates.documentId })
      .from(documentUpdates)
      .innerJoin(documents, eq(documents.id, documentUpdates.documentId))
      .where(
        and(
          eq(documents.workspaceId, workspaceId),
          eq(documentUpdates.authorId, userId),
          gte(documentUpdates.createdAt, from),
          lt(documentUpdates.createdAt, to),
        ),
      ),
  ]);
  const days: { documentId: string; day: string; inserted: number; removed: number }[] = [
    ...folded,
  ];
  for (const { documentId } of unfolded) {
    const counted = await pendingAuthorCounts(db, documentId);
    for (const count of counted) {
      if (count.userId !== userId || count.day < dayOf(from) || count.day >= dayOf(to)) continue;
      days.push({ documentId, day: count.day, inserted: count.inserted, removed: count.removed });
    }
  }
  return sumByDocument(days);
}

/** Days of writing added up per document. */
function sumByDocument(
  days: readonly { documentId: string; day: string; inserted: number; removed: number }[],
): WritingInPeriod[] {
  const byDocument = new Map<string, WritingInPeriod>();
  for (const { documentId, day, inserted, removed } of days) {
    const was = byDocument.get(documentId) ?? { documentId, inserted: 0, removed: 0, lastDay: day };
    byDocument.set(documentId, {
      documentId,
      inserted: was.inserted + inserted,
      removed: was.removed + removed,
      lastDay: day > was.lastDay ? day : was.lastDay,
    });
  }
  return [...byDocument.values()];
}
