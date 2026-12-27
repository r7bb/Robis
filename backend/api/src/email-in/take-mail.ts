import { randomUUID } from 'node:crypto';
import {
  type AuditActor,
  attachments,
  boardEmailInboxes,
  comments,
  type Database,
  emailInMessages,
  enqueue,
  holdLock,
  issues,
  projects,
  publishEvent,
  recordAudit,
  type Tx,
} from '@robis/database';
import type { MediaStorage } from '@robis/storage';
import { and, desc, eq, exists, inArray } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import { ApiError } from '../errors.ts';
import { assertRoomFor } from '../media/admit-upload.ts';
import { discardUpload } from '../media/discard-upload.ts';
import { MAX_UPLOAD_BYTES } from '../media/images.ts';
import { type Stored, storedAs } from '../media/stored-file.ts';
import { fileIssue } from '../routes/issues.ts';
import { filerOf } from '../routes/request-forms.ts';
import { keyTag, mailWords, referencedKeys, subjectTitle } from './mail-text.ts';
import {
  MAIL_ATTACHMENTS_MAX,
  type MailAttachment,
  type MailPayload,
  mailComment,
  mailDescription,
  noteName,
} from './payload.ts';

/**
 * A mail a board took (email in), written into Robis: a reply to a mail
 * this board took before becomes a comment on that one's issue; anything
 * else becomes a new issue, waiting in triage when the board has it on.
 * Either is filed as the admin who turned the address on while they may
 * file issues, else the workspace's longest-standing owner, as the request
 * form does, with the sender's address written into the words and nowhere
 * else. Its files are kept as uploads are, the rest left off with a note.
 */

/** A board's address that is on, on a board that is not archived. */
export type Inbox = {
  id: string;
  workspaceId: string;
  projectId: string;
  createdBy: string | null;
  secret: string;
};

/** The address behind a hook's token, if it is on; else null. */
export async function liveInbox(db: Database, token: string): Promise<Inbox | null> {
  const [row] = await db
    .select({
      id: boardEmailInboxes.id,
      workspaceId: boardEmailInboxes.workspaceId,
      projectId: boardEmailInboxes.projectId,
      createdBy: boardEmailInboxes.createdBy,
      secret: boardEmailInboxes.secret,
    })
    .from(boardEmailInboxes)
    .innerJoin(projects, eq(projects.id, boardEmailInboxes.projectId))
    .where(
      and(
        eq(boardEmailInboxes.token, token),
        eq(boardEmailInboxes.enabled, true),
        eq(projects.archived, false),
      ),
    );
  return row ?? null;
}

export type MailOutcome =
  | { outcome: 'issue' | 'comment'; issueKey: string; leftOff: number }
  | { outcome: 'duplicate' }
  | { outcome: 'dropped'; reason: string };

/** Whether this board took a mail with this key before. */
async function alreadyTaken(db: Database | Tx, inbox: Inbox, key: string) {
  const [row] = await db
    .select({ issueId: emailInMessages.issueId })
    .from(emailInMessages)
    .where(
      and(eq(emailInMessages.projectId, inbox.projectId), eq(emailInMessages.messageKey, key)),
    );
  return row !== undefined;
}

/**
 * The issue a reply goes on: the one a mail it answers was filed on or
 * added to, else the one its subject names as `[WEB-12]`, if that issue is
 * on this board and came in by email. So a sender can only add to threads
 * that began by mail, never to the board's other issues.
 */
async function threadOf(tx: Tx, inbox: Inbox, mail: MailPayload) {
  const keys = referencedKeys(mail.inReplyTo, mail.references);
  if (keys.length > 0) {
    const [row] = await tx
      .select({ id: issues.id, number: issues.number, key: projects.key })
      .from(emailInMessages)
      .innerJoin(issues, eq(issues.id, emailInMessages.issueId))
      .innerJoin(projects, eq(projects.id, issues.projectId))
      .where(
        and(
          eq(emailInMessages.projectId, inbox.projectId),
          inArray(emailInMessages.messageKey, keys),
          eq(issues.projectId, inbox.projectId),
          eq(issues.workspaceId, inbox.workspaceId),
        ),
      )
      .orderBy(desc(emailInMessages.createdAt))
      .limit(1);
    if (row) return row;
  }
  const tag = keyTag(mail.subject ?? '');
  if (!tag) return null;
  const [tagged] = await tx
    .select({ id: issues.id, number: issues.number, key: projects.key })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(
      and(
        eq(issues.projectId, inbox.projectId),
        eq(issues.workspaceId, inbox.workspaceId),
        eq(projects.key, tag.key),
        eq(issues.number, tag.number),
        exists(
          tx
            .select({ one: emailInMessages.issueId })
            .from(emailInMessages)
            .where(eq(emailInMessages.issueId, issues.id)),
        ),
      ),
    )
    .limit(1);
  return tagged ?? null;
}

/** A file kept from a mail: what was stored, and where. */
type Kept = { stored: Stored; storageKey: string };

/** The bytes a base64 string holds, or null when it is not base64. */
function decoded(base64: string): Uint8Array | null {
  const clean = base64.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) return null;
  return new Uint8Array(Buffer.from(clean, 'base64'));
}

/** Why one file was left off, or what was kept of it. */
async function keepOne(
  db: Database,
  storage: MediaStorage,
  workspaceId: string,
  file: MailAttachment,
  roomTaken: number,
): Promise<Kept | string> {
  const name = noteName(file.filename);
  const bytes = decoded(file.base64);
  if (!bytes || bytes.byteLength === 0) return `${name} (it could not be read)`;
  if (bytes.byteLength > MAX_UPLOAD_BYTES) return `${name} (it is too large)`;
  let stored: Stored;
  try {
    stored = await storedAs(bytes, file.contentType ?? '', file.filename ?? undefined);
  } catch {
    return `${name} (not a kind of file Robis keeps)`;
  }
  try {
    await assertRoomFor(db, workspaceId, roomTaken + stored.bytes.byteLength);
  } catch (error) {
    if (error instanceof ApiError) return `${name} (the workspace is out of storage)`;
    throw error;
  }
  const storageKey = `attachments/${workspaceId}/${randomUUID()}.${stored.extension}`;
  await storage.put(storageKey, stored.bytes, stored.contentType);
  return { stored, storageKey };
}

/** Each file checked and stored as an upload is, or a note saying why it was left off. */
async function keepFiles(
  db: Database,
  storage: MediaStorage,
  workspaceId: string,
  files: readonly MailAttachment[],
): Promise<{ kept: Kept[]; notes: string[] }> {
  const kept: Kept[] = [];
  const notes: string[] = [];
  for (const [index, file] of files.entries()) {
    if (index >= MAIL_ATTACHMENTS_MAX) {
      notes.push(
        `${noteName(file.filename)} (one email brings ${MAIL_ATTACHMENTS_MAX} files at most)`,
      );
      continue;
    }
    const room = kept.reduce((sum, one) => sum + one.stored.bytes.byteLength, 0);
    const one = await keepOne(db, storage, workspaceId, file, room);
    if (typeof one === 'string') notes.push(one);
    else kept.push(one);
  }
  return { kept, notes };
}

/** Thrown inside the transaction to leave it with nothing written. */
class Unfiled extends Error {
  constructor(readonly outcome: MailOutcome) {
    super(outcome.outcome);
  }
}

/** The kept files' rows, on the issue or on the comment a reply became. */
async function recordFiles(
  tx: Tx,
  actor: AuditActor,
  at: { workspaceId: string; issueId: string; commentId: string | null; uploaderId: string },
  kept: readonly Kept[],
) {
  for (const file of kept) {
    const [row] = await tx
      .insert(attachments)
      .values({
        ...at,
        storageKey: file.storageKey,
        contentType: file.stored.contentType,
        bytes: file.stored.bytes.byteLength,
        width: file.stored.width,
        height: file.stored.height,
        name: file.stored.name,
      })
      .returning({ id: attachments.id });
    await recordAudit(tx, actor, {
      workspaceId: at.workspaceId,
      entityType: 'attachment',
      entityId: row!.id,
      eventType: 'attachment.added',
      payload: {
        issueId: at.issueId,
        commentId: at.commentId,
        contentType: file.stored.contentType,
        bytes: file.stored.bytes.byteLength,
      },
    });
  }
}

/** A reply, as a comment on its thread's issue. */
async function addReply(
  tx: Tx,
  actor: AuditActor,
  inbox: Inbox,
  filer: { id: string },
  issueId: string,
  body: string,
) {
  const [comment] = await tx
    .insert(comments)
    .values({ workspaceId: inbox.workspaceId, issueId, authorId: filer.id, body })
    .returning({ id: comments.id });
  // No mentions are read from a stranger's words: whoever watches the
  // issue, filed it or has it hears of the comment, nobody else.
  await enqueue(tx, 'notify.mentions', { commentId: comment!.id });
  await recordAudit(tx, actor, {
    workspaceId: inbox.workspaceId,
    entityType: 'comment',
    entityId: comment!.id,
    eventType: 'comment.created',
    payload: { issueId },
  });
  return comment!.id;
}

/** Write one mail in: a comment on its thread, or a new issue. */
export async function takeMail(
  db: Database,
  storage: MediaStorage,
  {
    inbox,
    mail,
    sender,
    key,
    actor,
    log,
  }: {
    inbox: Inbox;
    mail: MailPayload;
    sender: string;
    key: string;
    actor: AuditActor;
    log: FastifyBaseLogger;
  },
): Promise<MailOutcome> {
  if (await alreadyTaken(db, inbox, key)) return { outcome: 'duplicate' };
  const { kept, notes } = await keepFiles(db, storage, inbox.workspaceId, mail.attachments ?? []);
  const words = mailWords(mail);

  let written: { outcome: 'issue' | 'comment'; issueId: string; issueKey: string; filerId: string };
  try {
    written = await db.transaction(async (tx) => {
      // One mail at a time per board, so the same mail sent twice at once is filed once.
      await holdLock(tx, `email-in-mail:${inbox.id}`);
      if (await alreadyTaken(tx, inbox, key)) throw new Unfiled({ outcome: 'duplicate' });
      const filer = await filerOf(tx, inbox);
      if (!filer) throw new Unfiled({ outcome: 'dropped', reason: 'no_filer' });
      const thread = await threadOf(tx, inbox, mail);
      const at = { workspaceId: inbox.workspaceId, uploaderId: filer.id };
      let made: { outcome: 'issue' | 'comment'; issueId: string; issueKey: string };
      if (thread) {
        const body = mailComment(words, sender, notes);
        const commentId = await addReply(tx, actor, inbox, filer, thread.id, body);
        await recordFiles(tx, actor, { ...at, issueId: thread.id, commentId }, kept);
        made = {
          outcome: 'comment',
          issueId: thread.id,
          issueKey: `${thread.key}-${thread.number}`,
        };
      } else {
        const issue = await fileIssue(tx, actor, {
          user: filer,
          workspaceId: inbox.workspaceId,
          projectId: inbox.projectId,
          input: {
            title: subjectTitle(mail.subject ?? ''),
            description: mailDescription(words, sender, notes),
            status: 'TODO',
            priority: 'NONE',
          },
          toTriage: true,
        });
        await recordFiles(tx, actor, { ...at, issueId: issue.id, commentId: null }, kept);
        made = { outcome: 'issue', issueId: issue.id, issueKey: issue.key };
      }
      await tx.insert(emailInMessages).values({
        workspaceId: inbox.workspaceId,
        projectId: inbox.projectId,
        issueId: made.issueId,
        messageKey: key,
      });
      return { ...made, filerId: filer.id };
    });
  } catch (error) {
    // No row points at what was stored, so nothing else would ever delete it.
    await Promise.all(kept.map((file) => discardUpload(storage, file.storageKey, log)));
    if (error instanceof Unfiled) return error.outcome;
    throw error;
  }

  await tell(db, inbox, written, kept.length > 0, log);
  return { outcome: written.outcome, issueKey: written.issueKey, leftOff: notes.length };
}

/**
 * Open boards and issue pages hear of it. The mail is kept either way: a
 * page that misses the event catches up on its next refresh, so a failed
 * publish is only logged.
 */
async function tell(
  db: Database,
  inbox: Inbox,
  written: { outcome: 'issue' | 'comment'; issueId: string; filerId: string },
  withFiles: boolean,
  log: FastifyBaseLogger,
) {
  const about = {
    workspaceId: inbox.workspaceId,
    issueId: written.issueId,
    actorId: written.filerId,
  };
  try {
    if (written.outcome === 'issue') {
      await publishEvent(db, { type: 'issue.created', projectId: inbox.projectId, ...about });
    } else {
      await publishEvent(db, { type: 'comment.created', ...about });
    }
    if (withFiles) await publishEvent(db, { type: 'attachment.changed', ...about });
  } catch (error) {
    log.warn({ err: error }, 'email in: board event not sent');
  }
}
