import { randomUUID } from 'node:crypto';
import {
  attachments,
  comments,
  type Database,
  issues,
  publishEvent,
  queueAttachmentPurge,
  recordAudit,
} from '@robis/database';
import { can, contracts, isUuid, sniffAudio, sniffPdf } from '@robis/shared';
import type { MediaStorage } from '@robis/storage';
import { and, asc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve, shape } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  acceptImageBodies,
  admitImageUpload,
  assertRoomFor,
  IMAGE_CSP,
} from '../media/admit-upload.ts';
import {
  AUDIO_UPLOAD_TYPES,
  audioName,
  toAudioFile,
  UnreadableAudioError,
} from '../media/audio-file.ts';
import { discardUpload } from '../media/discard-upload.ts';
import { MAX_UPLOAD_BYTES, toAttachment, UnreadableImageError } from '../media/images.ts';
import { downloadDisposition, pdfName, toPdf, UnreadablePdfError } from '../media/pdf.ts';
import {
  TEXT_TYPES,
  textKind,
  textName,
  toTextFile,
  UnreadableTextError,
} from '../media/text-file.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { withIdempotency } from '../plugins/idempotency.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/** A burst of screenshots is normal; a sustained stream is not. */
const UPLOADS_PER_MINUTE = 30;

type AttachmentRow = typeof attachments.$inferSelect;

/** The wire shape. The URL is an API route, never a storage location. */
function toWire(row: AttachmentRow) {
  return {
    id: row.id,
    issueId: row.issueId,
    commentId: row.commentId,
    uploaderId: row.uploaderId,
    contentType: row.contentType,
    bytes: row.bytes,
    width: row.width,
    height: row.height,
    name: row.name,
    createdAt: row.createdAt,
    url: `/workspaces/${row.workspaceId}/attachments/${row.id}`,
  };
}

/** What an upload becomes: its bytes as stored, and the fields its row needs. */
type Stored = {
  bytes: Uint8Array;
  contentType: string;
  extension: string;
  width: number | null;
  height: number | null;
  name: string | null;
};

/** What an upload is, by its first bytes, then its type and name. */
function kindOf(
  body: Uint8Array,
  declared: string,
  name?: string,
): 'pdf' | 'audio' | 'text' | 'image' {
  if (sniffPdf(body) || declared.startsWith('application/pdf')) return 'pdf';
  if (sniffAudio(body) || declared.startsWith('audio/')) return 'audio';
  if (!declared.startsWith('image/') && textKind(declared, name ?? '')) return 'text';
  return 'image';
}

/** Rewritten as each kind is (see their modules), with the fields its row needs. */
async function storedAs(body: Uint8Array, declared: string, name?: string): Promise<Stored> {
  const kind = kindOf(body, declared, name);
  if (kind === 'pdf') {
    const pdf = await toPdf(body, declared);
    return { ...pdf, width: null, height: null, name: pdfName(name) };
  }
  if (kind === 'audio') {
    const audio = await toAudioFile(body, name);
    return { ...audio, width: null, height: null, name: audioName(name, audio.contentType) };
  }
  if (kind === 'text') {
    const text = await toTextFile(body, declared, name);
    return { ...text, width: null, height: null, name: textName(name, text.contentType) };
  }
  const image = await toAttachment(body, declared);
  return { ...image, name: null };
}

/**
 * Turn an upload into what is stored: a PDF (by its first bytes, whatever
 * it was labelled) is rewritten without its metadata, a voice note is kept
 * as it came once its bytes are shown to be sound, a text file is kept
 * as it came once it is shown to be text, anything else goes through the
 * image path. Any kind of unreadable file is a 400.
 */
async function toStored(body: Uint8Array, declared: string, name?: string): Promise<Stored> {
  try {
    return await storedAs(body, declared, name);
  } catch (error) {
    if (error instanceof UnreadableImageError) {
      throw ApiError.badRequest(error.message, 'unreadable_image');
    }
    if (
      error instanceof UnreadablePdfError ||
      error instanceof UnreadableTextError ||
      error instanceof UnreadableAudioError
    ) {
      throw ApiError.badRequest(error.message, 'unreadable_file');
    }
    throw error;
  }
}

/**
 * Images and PDFs on issues and comments.
 *
 * Uploads are the raw image body, like profile pictures, through a parser
 * scoped to this plugin. Each one can carry an `Idempotency-Key`: an image
 * attached with no network is queued on the device and replayed on
 * reconnect, and the ledger (which fingerprints the bytes) makes the replay
 * return the first upload instead of storing a second copy.
 */
export async function attachmentRoutes(
  app: FastifyInstance,
  opts: { db: Database; storage: MediaStorage },
) {
  const { db, storage } = opts;

  acceptImageBodies(app);
  // PDFs, text files and voice notes too, here only: a profile picture or a story stays an image.
  // Plain text has a parser of Fastify's own, for words; here it is taken as it came.
  app.removeContentTypeParser('text/plain');
  app.addContentTypeParser(
    ['application/pdf', ...TEXT_TYPES, ...AUDIO_UPLOAD_TYPES],
    { parseAs: 'buffer', bodyLimit: MAX_UPLOAD_BYTES },
    (_request, body, done) => done(null, body),
  );

  const uploadLimit = rateLimit({
    name: 'attachment-upload',
    limit: UPLOADS_PER_MINUTE,
    windowMs: 60_000,
  });

  /** Refused before the body is read: its size, a session, the storage limit. */
  const admitUpload = admitImageUpload(db);

  /** Tell open issue pages to re-read their images. Never fails the request. */
  async function notifyChanged(workspaceId: string, issueId: string, actorId: string) {
    try {
      await publishEvent(db, { type: 'attachment.changed', workspaceId, issueId, actorId });
    } catch (error) {
      app.log.warn({ err: error }, 'attachment: change not published');
    }
  }

  /** The issue, if it is in this workspace; 404 otherwise, never 403. */
  async function issueIn(workspaceId: string, issueId: string) {
    if (!isUuid(issueId)) throw ApiError.notFound('Issue not found');
    const [issue] = await db
      .select({ id: issues.id, projectId: issues.projectId })
      .from(issues)
      .where(and(eq(issues.id, issueId), eq(issues.workspaceId, workspaceId)))
      .limit(1);
    if (!issue) throw ApiError.notFound('Issue not found');
    return issue;
  }

  async function attachmentIn(workspaceId: string, attachmentId: string) {
    if (!isUuid(attachmentId)) throw ApiError.notFound('Attachment not found');
    const [row] = await db
      .select()
      .from(attachments)
      .where(and(eq(attachments.id, attachmentId), eq(attachments.workspaceId, workspaceId)))
      .limit(1);
    if (!row) throw ApiError.notFound('Attachment not found');
    return row;
  }

  serve(
    app,
    contracts['attachments.upload'],
    {
      // The limit with the other checks made before the body is read (stage
      // 3, item 31): an upload over it is refused without being received.
      onRequest: [admitUpload, uploadLimit],
      preHandler: [requireAuth, requireMembership(db, 'attachment:create')],
    },
    async (request, { params: { issueId }, query: { commentId, name } }, reply) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      // Image bytes, not JSON: the route's own parser hands them over as they came.
      const body = request.body;

      const issue = await issueIn(workspaceId, issueId);

      // A comment's attachment belongs to that comment's author: nobody can
      // add pictures to words someone else wrote.
      if (commentId !== undefined) {
        if (!isUuid(commentId)) throw ApiError.notFound('Comment not found');
        const [comment] = await db
          .select({ authorId: comments.authorId })
          .from(comments)
          .where(and(eq(comments.id, commentId), eq(comments.issueId, issueId)))
          .limit(1);
        if (!comment) throw ApiError.notFound('Comment not found');
        if (comment.authorId !== user.id) throw ApiError.forbidden();
      }

      if (!(body instanceof Uint8Array) || body.byteLength === 0) {
        throw new ApiError(
          415,
          'unsupported_media_type',
          'Upload a JPEG, PNG, WebP or AVIF image, a PDF, a .txt, .log, .csv or .md file, or a voice note',
        );
      }

      return withIdempotency(db, request, reply, 201, async () => {
        const image = await toStored(body, request.headers['content-type'] ?? '', name);
        // Again with the size as stored: the early check trusts Content-Length,
        // which a chunked upload does not send, and a rewritten PDF can grow.
        await assertRoomFor(db, workspaceId, image.bytes.byteLength);

        const key = `attachments/${workspaceId}/${randomUUID()}.${image.extension}`;
        await storage.put(key, image.bytes, image.contentType);

        let row: AttachmentRow;
        try {
          row = await db.transaction(async (tx) => {
            const [created] = await tx
              .insert(attachments)
              .values({
                workspaceId,
                issueId,
                commentId: commentId ?? null,
                uploaderId: user.id,
                storageKey: key,
                contentType: image.contentType,
                bytes: image.bytes.byteLength,
                width: image.width,
                height: image.height,
                name: image.name,
              })
              .returning();

            await recordAudit(tx, auditActor(request), {
              workspaceId,
              entityType: 'attachment',
              entityId: created!.id,
              eventType: 'attachment.added',
              payload: {
                issueId,
                commentId: commentId ?? null,
                contentType: image.contentType,
                bytes: image.bytes.byteLength,
              },
            });

            return created!;
          });
        } catch (error) {
          // The row never pointed at it, so nothing else would ever delete it.
          await discardUpload(storage, key, request.log);
          throw error;
        }

        // After the commit, and best-effort: the image exists now, and a
        // failed notification must not undo it or turn it into an error.
        await notifyChanged(workspaceId, issue.id, user.id);

        return shape(contracts['attachments.upload'], { attachment: toWire(row) });
      });
    },
  );

  serve(
    app,
    contracts['attachments.list'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params: { issueId } }) => {
      const { workspaceId } = currentMembership(request);
      await issueIn(workspaceId, issueId);

      const rows = await db
        .select()
        .from(attachments)
        .where(and(eq(attachments.issueId, issueId), eq(attachments.workspaceId, workspaceId)))
        .orderBy(asc(attachments.createdAt));

      return { attachments: rows.map(toWire) };
    },
  );

  /**
   * The file itself, streamed, for members only: an image shown in place,
   * a PDF downloaded under its name rather than opened on this address.
   *
   * The membership check runs on every request, so a copied link shows
   * nothing outside the workspace, and the answer to a non-member is the
   * same 404 a missing id gets.
   */
  app.get(
    '/workspaces/:workspaceId/attachments/:attachmentId',
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, reply) => {
      const { workspaceId } = currentMembership(request);
      const { attachmentId } = request.params as { attachmentId: string };
      const row = await attachmentIn(workspaceId, attachmentId);

      const object = await storage.open(row.storageKey);
      if (!object) throw ApiError.notFound('Attachment not found');

      return (
        reply
          // Text is said to be UTF-8, which is all that is taken, so no browser guesses otherwise.
          .header(
            'content-type',
            row.contentType.startsWith('text/')
              ? `${row.contentType}; charset=utf-8`
              : row.contentType,
          )
          .header('content-length', String(object.size))
          .header(
            'content-disposition',
            row.name ? downloadDisposition(row.name) : `inline; filename="attachment-${row.id}"`,
          )
          .header('cache-control', 'private, max-age=300')
          .header('vary', 'Cookie')
          .header('x-content-type-options', 'nosniff')
          .header('content-security-policy', IMAGE_CSP)
          .header('cross-origin-resource-policy', 'same-site')
          .send(object.stream)
      );
    },
  );

  serve(
    app,
    contracts['attachments.delete'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params: { attachmentId } }) => {
      const user = currentUser(request);
      const { workspaceId, role } = currentMembership(request);
      const row = await attachmentIn(workspaceId, attachmentId);

      const own = row.uploaderId === user.id;
      const allowed = own ? can(role, 'attachment:delete_own') : can(role, 'attachment:delete_any');
      if (!allowed) throw ApiError.forbidden();

      await db.transaction(async (tx) => {
        // Queued with the delete, so the file goes even if storage is down
        // right now: the job retries, where an inline delete would only log.
        await queueAttachmentPurge(tx, eq(attachments.id, row.id));

        const deleted = await tx
          .delete(attachments)
          .where(eq(attachments.id, row.id))
          .returning({ id: attachments.id });
        if (deleted.length === 0) throw ApiError.notFound('Attachment not found');

        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'attachment',
          entityId: row.id,
          eventType: 'attachment.deleted',
          payload: { issueId: row.issueId, commentId: row.commentId, moderated: !own },
        });
      });

      await notifyChanged(workspaceId, row.issueId, user.id);

      return undefined;
    },
  );
}
