import { and, asc, desc, eq, inArray, lte, notInArray } from 'drizzle-orm';
import * as Y from 'yjs';
import { authorCounts, foldAuthorCounts } from './document-authors.ts';
import type { Database, Executor } from './index.ts';
import { compactingDocuments, MinutesLockedError, minutesLockOf } from './minutes-lock.ts';
import {
  charterDocuments,
  charterDocumentUpdates,
  documents,
  documentUpdates,
  documentVersions,
} from './schema.ts';

/**
 * Persistence for Yjs documents.
 *
 * The storage shape is a compacted snapshot plus an append-only log of updates
 * recorded after it. Writing a full snapshot per keystroke would rewrite the
 * whole document for a one-character edit; appending keeps a write proportional
 * to the change. The log is folded back into the snapshot once it grows past
 * `COMPACT_THRESHOLD`.
 *
 * Nothing here interprets the bytes. Yjs owns the merge semantics, which is
 * what makes concurrent edits converge without the server choosing a winner.
 */

/** Fold the update log into the snapshot once it reaches this many rows. */
export const COMPACT_THRESHOLD = 100;

/** Rebuild a document's current state from its snapshot plus pending updates. */
export async function loadDocument(
  db: Executor,
  documentId: string,
  /**
   * Where the words are read from: the tables, or, for the worker, the
   * views that hold team charters' words and no other document's.
   */
  from: 'tables' | 'charters' = 'tables',
): Promise<Y.Doc> {
  const doc = new Y.Doc();
  const stored = from === 'charters' ? charterDocuments : documents;
  const updates = from === 'charters' ? charterDocumentUpdates : documentUpdates;

  const [row] = await db
    .select({ snapshot: stored.snapshot })
    .from(stored)
    .where(eq(stored.id, documentId))
    .limit(1);

  if (row?.snapshot) Y.applyUpdate(doc, row.snapshot);

  const pending = await db
    .select({ update: updates.update })
    .from(updates)
    .where(eq(updates.documentId, documentId))
    .orderBy(asc(updates.seq));

  // Yjs updates are commutative, so replay order does not affect the result --
  // but applying them in sequence order keeps the intermediate states sane if
  // this ever needs stepping through for debugging.
  for (const { update } of pending) Y.applyUpdate(doc, update);

  return doc;
}

/**
 * `loadDocument` for several documents at once, in two queries whatever
 * their number: each id's current state, an empty one for an id with no
 * row. For a short list (a meeting's papers); it reads every snapshot whole.
 */
export async function loadDocuments(
  db: Executor,
  documentIds: readonly string[],
): Promise<Map<string, Y.Doc>> {
  const ids = [...new Set(documentIds)];
  const docs = new Map(ids.map((id) => [id, new Y.Doc()]));
  if (ids.length === 0) return docs;
  const [stored, pending] = await Promise.all([
    db
      .select({ id: documents.id, snapshot: documents.snapshot })
      .from(documents)
      .where(inArray(documents.id, ids)),
    db
      .select({ documentId: documentUpdates.documentId, update: documentUpdates.update })
      .from(documentUpdates)
      .where(inArray(documentUpdates.documentId, ids))
      .orderBy(asc(documentUpdates.documentId), asc(documentUpdates.seq)),
  ]);
  for (const { id, snapshot } of stored) {
    const doc = docs.get(id);
    if (doc && snapshot) Y.applyUpdate(doc, snapshot);
  }
  for (const { documentId, update } of pending) {
    const doc = docs.get(documentId);
    if (doc) Y.applyUpdate(doc, update);
  }
  return docs;
}

/**
 * Append one update. Returns the sequence number the server assigned it.
 * `authorId` is the person who typed it; null for an agent run from the
 * server, which records itself. Submitted and approved minutes refuse it
 * (`MinutesLockedError`), whoever sends it.
 */
export async function appendUpdate(
  db: Executor,
  documentId: string,
  update: Uint8Array,
  authorId: string | null = null,
): Promise<number> {
  try {
    const [row] = await db
      .insert(documentUpdates)
      .values({ documentId, update, authorId })
      .returning({ seq: documentUpdates.seq });
    return row!.seq;
  } catch (error) {
    // Submitted or approved minutes: the trigger refused it (minutes-lock.ts).
    const locked = minutesLockOf(error);
    if (locked) throw new MinutesLockedError(documentId, locked);
    throw error;
  }
}

export async function countUpdates(db: Executor, documentId: string): Promise<number> {
  const rows = await db
    .select({ seq: documentUpdates.seq })
    .from(documentUpdates)
    .where(eq(documentUpdates.documentId, documentId));

  return rows.length;
}

/**
 * Merge the update log into the snapshot, keeping per author counts of
 * what the merged updates wrote (`document-authors.ts`).
 *
 * Deletes only rows up to the sequence number that was read. An update appended
 * while compaction is in flight has a higher `seq` and survives -- without that
 * bound, a concurrent edit would be merged into nothing and then deleted.
 *
 * One transaction, holding the document's row: the counts are added once
 * for the updates deleted, so a second compaction running at the same time
 * waits, then finds them gone and counts nothing. The lock is `no key
 * update`, which an append (a foreign key check, `key share`) does not wait
 * for, so typing carries on while a document compacts.
 */
export async function compactDocument(db: Database, documentId: string): Promise<void> {
  await db.transaction(async (tx) => {
    // Folding the log keeps the words as they are, so minutes' lock lets it through.
    await compactingDocuments(tx);
    const [row] = await tx
      .select({ snapshot: documents.snapshot, workspaceId: documents.workspaceId })
      .from(documents)
      .where(eq(documents.id, documentId))
      .limit(1)
      .for('no key update');
    if (!row) return;

    const pending = await tx
      .select({
        seq: documentUpdates.seq,
        update: documentUpdates.update,
        authorId: documentUpdates.authorId,
        createdAt: documentUpdates.createdAt,
      })
      .from(documentUpdates)
      .where(eq(documentUpdates.documentId, documentId))
      .orderBy(asc(documentUpdates.seq));

    if (pending.length === 0) return;

    const highestSeq = pending.at(-1)!.seq;

    const doc = new Y.Doc();
    if (row.snapshot) Y.applyUpdate(doc, row.snapshot);
    // Applies every update to `doc` as it counts them.
    const counts = authorCounts(doc, pending);
    await foldAuthorCounts(tx, row.workspaceId, documentId, counts);

    await tx
      .update(documents)
      .set({ snapshot: Y.encodeStateAsUpdate(doc), updatedAt: new Date() })
      .where(eq(documents.id, documentId));

    await tx
      .delete(documentUpdates)
      .where(and(eq(documentUpdates.documentId, documentId), lte(documentUpdates.seq, highestSeq)));
  });
}

/**
 * Append an update, compacting when the log has grown enough.
 *
 * `plainText` is the rendered document, supplied by whoever already has it in
 * memory. Search cannot read the CRDT encoding, and re-deriving the text here
 * would mean rebuilding the whole document on every keystroke batch.
 */
/**
 * Returns the stored update's sequence number, for peers to read it by.
 * `authorId` is who typed it, kept through compaction as counts.
 */
export async function recordUpdate(
  db: Database,
  documentId: string,
  update: Uint8Array,
  plainText?: string,
  authorId: string | null = null,
): Promise<number> {
  const seq = await appendUpdate(db, documentId, update, authorId);

  if (plainText !== undefined) {
    await db
      .update(documents)
      .set({ searchText: plainText, updatedAt: new Date() })
      .where(eq(documents.id, documentId));
  }

  if ((await countUpdates(db, documentId)) >= COMPACT_THRESHOLD) {
    await compactDocument(db, documentId);
  }
  return seq;
}

/** At most one version in this long, however much is typed. */
export const VERSION_EVERY_MS = 10 * 60_000;
/** Versions kept per document; past this, the oldest go. */
export const VERSIONS_KEPT = 50;

/**
 * Keep this text as a version (History), when the last one kept is older
 * than `VERSION_EVERY_MS` and reads differently; the first edit after a quiet
 * spell is kept at once. Returns whether one was kept. Only the latest
 * `VERSIONS_KEPT` stay.
 */
export async function recordVersion(
  db: Executor,
  documentId: string,
  text: string,
  now: Date = new Date(),
  /** Kept however recent the last: the text about to be replaced by a restore. */
  { whatever = false }: { whatever?: boolean } = {},
): Promise<boolean> {
  const [last] = await db
    .select({ text: documentVersions.text, createdAt: documentVersions.createdAt })
    .from(documentVersions)
    .where(eq(documentVersions.documentId, documentId))
    .orderBy(desc(documentVersions.createdAt))
    .limit(1);
  const tooSoon = !whatever && last && now.getTime() - last.createdAt.getTime() < VERSION_EVERY_MS;
  if (last && (last.text === text || tooSoon)) return false;
  await db.insert(documentVersions).values({ documentId, text, createdAt: now });
  const kept = db
    .select({ id: documentVersions.id })
    .from(documentVersions)
    .where(eq(documentVersions.documentId, documentId))
    .orderBy(desc(documentVersions.createdAt))
    .limit(VERSIONS_KEPT);
  await db
    .delete(documentVersions)
    .where(and(eq(documentVersions.documentId, documentId), notInArray(documentVersions.id, kept)));
  return true;
}

/**
 * Edit `content` to read `next`, touching only the stretch that differs:
 * the words either side that read the same stay as they are, so an edit
 * someone makes there at the same moment, and their cursor, survive. Never
 * splits a surrogate pair, which the shared text would mangle.
 */
function rewriteText(content: Y.Text, next: string): void {
  const prev = content.toString();
  let start = 0;
  while (start < prev.length && start < next.length && prev[start] === next[start]) start++;
  if (start > 0 && isHighSurrogate(prev.charCodeAt(start - 1))) start--;
  let end = 0;
  while (
    end < prev.length - start &&
    end < next.length - start &&
    prev[prev.length - 1 - end] === next[next.length - 1 - end]
  ) {
    end++;
  }
  if (end > 0 && isLowSurrogate(prev.charCodeAt(prev.length - end))) end--;
  const removed = prev.length - start - end;
  if (removed > 0) content.delete(start, removed);
  const added = next.slice(start, next.length - end);
  if (added) content.insert(start, added);
}

const isHighSurrogate = (code: number) => code >= 0xd800 && code <= 0xdbff;
const isLowSurrogate = (code: number) => code >= 0xdc00 && code <= 0xdfff;

/** What putting a version back did, or why it did nothing. */
export type RestoreOutcome =
  | { kind: 'missing' }
  | { kind: 'same' }
  | {
      kind: 'restored';
      /** The version put back. */
      from: { id: string; createdAt: Date };
      /** The new version holding its words, the newest of all. */
      version: { id: string; createdAt: Date };
      /** Whether the words it replaced were kept as a version first. */
      keptBefore: boolean;
      /** The stored edit's sequence number, for the gateways to read it by. */
      seq: number;
    };

/**
 * Write `text` over a document's words as one stored edit, changing only
 * the stretch that differs, and keep its search text in step. Returns the
 * edit's sequence number. Holds the document's row first. The minutes
 * lock (O5) refuses it, as any stored edit, while the document is
 * submitted or approved minutes, unless the minutes are being settled.
 */
export async function writeDocumentText(
  tx: Executor,
  documentId: string,
  text: string,
  authorId: string | null,
  now: Date = new Date(),
): Promise<number> {
  // Held as compaction and a restore hold it, so the words read are the words replaced.
  await tx
    .select({ id: documents.id })
    .from(documents)
    .where(eq(documents.id, documentId))
    .for('no key update');
  const doc = await loadDocument(tx, documentId);
  const before = Y.encodeStateVector(doc);
  doc.transact(() => rewriteText(doc.getText('content'), text));
  const seq = await appendUpdate(tx, documentId, Y.encodeStateAsUpdate(doc, before), authorId);
  await tx
    .update(documents)
    .set({ searchText: text, updatedAt: now })
    .where(eq(documents.id, documentId));
  return seq;
}

/**
 * Restore this version (Rewind, R6): write a kept version's words into the
 * document as one edit by `authorId` (null for an agent, which records
 * itself), and keep them as a new version. The words it replaces are kept
 * first, however recent the last version, unless the latest version
 * already reads so. Only ever adds versions: none is removed or changed,
 * not even past `VERSIONS_KEPT`, which ordinary edits keep to later.
 *
 * Run in a transaction that has already found the document is one the
 * person may edit. Holds the document's row (`no key update`, as
 * compaction does), so two restores, or a restore and a compaction, take
 * turns. An edit typed on a gateway in the last moment and not yet stored
 * is not seen here; it stays where it was typed, as any edit made at the
 * same moment as another does.
 */
export async function restoreVersion(
  tx: Executor,
  documentId: string,
  versionId: string,
  authorId: string | null,
  now: Date = new Date(),
): Promise<RestoreOutcome> {
  const [held] = await tx
    .select({ id: documents.id })
    .from(documents)
    .where(eq(documents.id, documentId))
    .for('no key update');
  if (!held) return { kind: 'missing' };
  const [version] = await tx
    .select({
      id: documentVersions.id,
      text: documentVersions.text,
      createdAt: documentVersions.createdAt,
    })
    .from(documentVersions)
    .where(and(eq(documentVersions.id, versionId), eq(documentVersions.documentId, documentId)));
  if (!version) return { kind: 'missing' };

  const doc = await loadDocument(tx, documentId);
  const current = documentText(doc);
  if (current === version.text) return { kind: 'same' };

  const [latest] = await tx
    .select({ text: documentVersions.text })
    .from(documentVersions)
    .where(eq(documentVersions.documentId, documentId))
    .orderBy(desc(documentVersions.createdAt))
    .limit(1);
  const keptBefore = latest?.text !== current;
  if (keptBefore) {
    await tx.insert(documentVersions).values({ documentId, text: current, createdAt: now });
  }

  const before = Y.encodeStateVector(doc);
  doc.transact(() => rewriteText(doc.getText('content'), version.text));
  const seq = await appendUpdate(tx, documentId, Y.encodeStateAsUpdate(doc, before), authorId);
  await tx
    .update(documents)
    .set({ searchText: version.text, updatedAt: now })
    .where(eq(documents.id, documentId));

  // A moment after the words it replaced, so the two keep their order.
  const restoredAt = new Date(now.getTime() + (keptBefore ? 1 : 0));
  const [kept] = await tx
    .insert(documentVersions)
    .values({ documentId, text: version.text, createdAt: restoredAt })
    .returning({ id: documentVersions.id, createdAt: documentVersions.createdAt });
  return {
    kind: 'restored',
    from: { id: version.id, createdAt: version.createdAt },
    version: kept!,
    keptBefore,
    seq,
  };
}

/**
 * One stored update by its sequence number, for a gateway relaying another's
 * edit (stage 3, item 25). Null when it is gone: folded into the snapshot by
 * compaction, or its document deleted.
 */
export async function loadUpdate(
  db: Executor,
  documentId: string,
  seq: number,
): Promise<Uint8Array | null> {
  const [row] = await db
    .select({ update: documentUpdates.update })
    .from(documentUpdates)
    .where(and(eq(documentUpdates.seq, seq), eq(documentUpdates.documentId, documentId)))
    .limit(1);
  return row ? new Uint8Array(row.update) : null;
}

/** Plain-text rendering of the document's shared text, for search and previews. */
export function documentText(doc: Y.Doc): string {
  return doc.getText('content').toString();
}

/**
 * A document's first state holding `text`, as the editor keeps it (one
 * shared text named `content`): for a document made with words already in
 * it, such as the demo workspace's (C5).
 */
export function textSnapshot(text: string): Uint8Array {
  const doc = new Y.Doc();
  doc.getText('content').insert(0, text);
  return Y.encodeStateAsUpdate(doc);
}
