import {
  documents,
  documentVisibleTo,
  type Executor,
  meetingPaperNotes,
  meetingPapers,
  type Tx,
} from '@robis/database';
import { isUuid } from '@robis/shared';
import { and, eq, type SQL, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { holdMembership } from '../service-hours/write.ts';

/**
 * A person's own notes on a meeting's papers, made while preparing. Every
 * write here is held to the asker's own row: nothing takes whose notes
 * they are, so nobody else, not an admin and not the owner, changes them.
 * A note is read by its writer alone unless they share it, when the others
 * who may open the paper read it too (`paper-notes-shared.ts`); unsharing
 * makes it theirs alone again at once. Saving or sharing writes nothing to
 * the audit trail and sends no realtime event, not even that a note was
 * written. A note shows only on a paper its writer may still open; one
 * whose document they can no longer open waits, out of sight, in their
 * account copy until they leave the workspace.
 */

export type PaperAt = { workspaceId: string; meetingId: string; documentId: string };

const paperNotFound = () => ApiError.notFound('That paper is not on this meeting');

/** The viewer's own notes on a meeting's papers, by document, with whether each is shared. */
export async function notesOfViewer(
  db: Executor,
  workspaceId: string,
  meetingId: string,
  viewerId: string,
) {
  const rows = await db
    .select({
      documentId: meetingPaperNotes.documentId,
      body: meetingPaperNotes.body,
      shared: sql<boolean>`${meetingPaperNotes.sharedAt} is not null`,
    })
    .from(meetingPaperNotes)
    .where(
      and(
        eq(meetingPaperNotes.workspaceId, workspaceId),
        eq(meetingPaperNotes.meetingId, meetingId),
        eq(meetingPaperNotes.userId, viewerId),
      ),
    );
  return new Map(rows.map(({ documentId, ...note }) => [documentId, note]));
}

/**
 * Hold the paper while a note is written to it, if it is on the meeting
 * and its document is one the writer may open; a 404 otherwise. Held, so
 * a paper taken off at the same moment is a 404, not a broken key.
 */
async function holdPaper(tx: Tx, paper: PaperAt, writerId: string) {
  if (!isUuid(paper.documentId)) throw paperNotFound();
  const [held] = await tx
    .select({ documentId: meetingPapers.documentId })
    .from(meetingPapers)
    .innerJoin(
      documents,
      and(eq(documents.id, meetingPapers.documentId), eq(documents.workspaceId, paper.workspaceId)),
    )
    .where(
      and(
        eq(meetingPapers.workspaceId, paper.workspaceId),
        eq(meetingPapers.meetingId, paper.meetingId),
        eq(meetingPapers.documentId, paper.documentId),
        documentVisibleTo(writerId),
      ),
    )
    .for('key share', { of: meetingPapers });
  if (!held) throw paperNotFound();
}

/**
 * When the note was shared, as a save leaves it: shared from now unless it
 * already was (kept), no longer shared, or, left out, as it was.
 */
function sharedAtAfter(shared: boolean | undefined) {
  if (shared === undefined) return sql`${meetingPaperNotes.sharedAt}`;
  return shared ? sql`coalesce(${meetingPaperNotes.sharedAt}, now())` : null;
}

/**
 * Save the writer's own notes on a paper of a meeting the caller found in
 * the workspace, or clear them when blank. `shared` shares them with the
 * others who may open the paper, or makes them the writer's alone again;
 * left out, a note keeps its choice and a new one is not shared. The
 * membership row is taken first, as forgetPaperNotes takes it, so someone
 * removed at the same moment leaves no note behind.
 */
export async function saveNote(
  tx: Tx,
  paper: PaperAt,
  writerId: string,
  change: { text?: string | undefined; shared?: boolean | undefined },
) {
  if (!(await holdMembership(tx, paper.workspaceId, writerId, 'share'))) {
    throw ApiError.notFound('Workspace not found');
  }
  await holdPaper(tx, paper, writerId);
  const mine = and(
    eq(meetingPaperNotes.meetingId, paper.meetingId),
    eq(meetingPaperNotes.documentId, paper.documentId),
    eq(meetingPaperNotes.userId, writerId),
  );
  if (change.text === undefined) return shareOnly(tx, mine, change.shared);
  const body = change.text.trim();
  if (body === '') {
    await tx.delete(meetingPaperNotes).where(mine);
    return { myNote: null, updatedAt: null, shared: false };
  }
  const [saved] = await tx
    .insert(meetingPaperNotes)
    .values({
      workspaceId: paper.workspaceId,
      meetingId: paper.meetingId,
      documentId: paper.documentId,
      userId: writerId,
      body,
      sharedAt: change.shared ? sql`now()` : null,
    })
    .onConflictDoUpdate({
      target: [meetingPaperNotes.meetingId, meetingPaperNotes.documentId, meetingPaperNotes.userId],
      set: { body, updatedAt: sql`now()`, sharedAt: sharedAtAfter(change.shared) },
    })
    .returning({
      myNote: meetingPaperNotes.body,
      updatedAt: meetingPaperNotes.updatedAt,
      shared: sql<boolean>`${meetingPaperNotes.sharedAt} is not null`,
    });
  return saved!;
}

/**
 * Only the sharing changes: the words and when they last changed stay, so
 * unticking Share never writes back older words over newer ones saved
 * elsewhere. With no note there is nothing to change.
 */
async function shareOnly(tx: Tx, mine: SQL | undefined, shared: boolean | undefined) {
  const [row] = await tx
    .update(meetingPaperNotes)
    .set({ sharedAt: sharedAtAfter(shared) })
    .where(mine)
    .returning({
      myNote: meetingPaperNotes.body,
      updatedAt: meetingPaperNotes.updatedAt,
      shared: sql<boolean>`${meetingPaperNotes.sharedAt} is not null`,
    });
  return row ?? { myNote: null, updatedAt: null, shared: false };
}

/**
 * Someone leaving or removed takes their notes on papers with them, so
 * nothing of theirs waits to show again if they ever come back.
 */
export async function forgetPaperNotes(tx: Tx, workspaceId: string, userId: string) {
  await holdMembership(tx, workspaceId, userId, 'update');
  await tx
    .delete(meetingPaperNotes)
    .where(
      and(eq(meetingPaperNotes.workspaceId, workspaceId), eq(meetingPaperNotes.userId, userId)),
    );
}
