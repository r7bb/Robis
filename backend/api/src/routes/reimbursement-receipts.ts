import { randomUUID } from 'node:crypto';
import {
  type Database,
  type Executor,
  queueReceiptPurge,
  recordAudit,
  reimbursementReceipts,
} from '@robis/database';
import {
  can,
  contracts,
  isUuid,
  REIMBURSEMENT_RECEIPTS_MAX,
  requesterMayEdit,
  seatToday,
} from '@robis/shared';
import type { MediaStorage } from '@robis/storage';
import { and, count, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve, shape } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  acceptImageBodies,
  admitImageUpload,
  assertRoomFor,
  IMAGE_CSP,
} from '../media/admit-upload.ts';
import { discardUpload } from '../media/discard-upload.ts';
import { MAX_UPLOAD_BYTES, UnreadableImageError } from '../media/images.ts';
import { downloadDisposition, UnreadablePdfError } from '../media/pdf.ts';
import { type Stored, storedAs } from '../media/stored-file.ts';
import { requireSeats } from '../organization/store.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { withIdempotency } from '../plugins/idempotency.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { type Reader, requestFor, seatsHeldBy } from '../reimbursements/access.ts';
import { receiptView } from '../reimbursements/store.ts';

/** As for an issue's pictures: a burst of receipts is normal; a sustained stream is not. */
const UPLOADS_PER_MINUTE = 30;

const RECEIPT_TYPES = 'Upload a receipt as a JPEG, PNG, WebP or AVIF image, or a PDF';

/** A receipt is a picture or a PDF, as it reads: anything else is refused. */
function isReceipt(stored: Stored): boolean {
  return stored.contentType.startsWith('image/') || stored.contentType === 'application/pdf';
}

/**
 * Turn an upload into what is stored, exactly as an issue's attachments
 * are (`media/stored-file.ts`): an image re-encoded without its metadata,
 * a PDF rewritten without its metadata, scripts and embedded files. A
 * receipt is only ever one of those two; anything unreadable is a 400.
 */
async function toReceipt(body: Uint8Array, declared: string, name?: string): Promise<Stored> {
  if (!declared.startsWith('image/') && !declared.startsWith('application/pdf')) {
    throw new ApiError(415, 'unsupported_media_type', RECEIPT_TYPES);
  }
  try {
    const stored = await storedAs(body, declared, name);
    if (!isReceipt(stored)) throw new ApiError(415, 'unsupported_media_type', RECEIPT_TYPES);
    return stored;
  } catch (error) {
    if (error instanceof UnreadableImageError || error instanceof UnreadablePdfError) {
      throw ApiError.badRequest(error.message, 'unreadable_file');
    }
    throw error;
  }
}

/**
 * Receipts on reimbursement requests (organization mode), stored and
 * served the way an issue's attachments are: the same limits and checks,
 * counted in the workspace's storage, served from a route that checks who
 * may read the request on every request, never from a storage address.
 * Only the requester adds or takes off a receipt, and only while they may
 * still change the request.
 */
export async function reimbursementReceiptRoutes(
  app: FastifyInstance,
  opts: { db: Database; storage: MediaStorage },
) {
  const { db, storage } = opts;

  acceptImageBodies(app);
  app.addContentTypeParser(
    'application/pdf',
    { parseAs: 'buffer', bodyLimit: MAX_UPLOAD_BYTES },
    (_request, body, done) => done(null, body),
  );

  const uploadLimit = rateLimit({
    name: 'reimbursement-receipt',
    limit: UPLOADS_PER_MINUTE,
    windowMs: 60_000,
  });
  const reading = [requireAuth, requireMembership(db, 'reimbursement:file'), requireSeats(db)];

  async function readerOf(request: FastifyRequest): Promise<Reader> {
    const { workspaceId, role } = currentMembership(request);
    const user = currentUser(request);
    return {
      userId: user.id,
      isAdmin: can(role, 'reimbursement:manage') && user.kind !== 'agent',
      heldSeatIds: await seatsHeldBy(db, workspaceId, user.id, seatToday()),
    };
  }

  /**
   * The requester's own request, while they may still change it. Asked
   * once before the body is processed, to refuse early, and again inside
   * the write with the row locked: a submit or an approval in between
   * waits for the write, or the write sees it and is refused.
   */
  async function ownEditable(
    request: FastifyRequest,
    requestId: string,
    executor: Executor = db,
    reader?: Reader,
  ) {
    const { workspaceId } = currentMembership(request);
    const who = reader ?? (await readerOf(request));
    const row = await requestFor(executor, workspaceId, requestId, who, {
      lock: executor !== db,
    });
    if (row.requesterId !== who.userId) throw ApiError.forbidden();
    if (!requesterMayEdit(row.state)) {
      throw ApiError.conflict('Only a draft or a request sent back can change', 'not_editable');
    }
    return row;
  }

  serve(
    app,
    contracts['reimbursements.addReceipt'],
    {
      // Refused before the body is read: its size, a session, the storage limit.
      onRequest: [admitImageUpload(db), uploadLimit],
      preHandler: reading,
    },
    async (request, { params: { requestId }, query: { name } }, reply) => {
      const { workspaceId } = currentMembership(request);
      const user = currentUser(request);
      const reader = await readerOf(request);
      // Early, before the work on the file; asked again under the lock below.
      await ownEditable(request, requestId, db, reader);
      const body = request.body;
      if (!(body instanceof Uint8Array) || body.byteLength === 0) {
        throw new ApiError(415, 'unsupported_media_type', RECEIPT_TYPES);
      }

      return withIdempotency(db, request, reply, 201, async () => {
        const stored = await toReceipt(body, request.headers['content-type'] ?? '', name);
        // Again with the size as stored: a chunked upload sends no length, and a rewritten PDF can grow.
        await assertRoomFor(db, workspaceId, stored.bytes.byteLength);

        const key = `receipts/${workspaceId}/${randomUUID()}.${stored.extension}`;
        await storage.put(key, stored.bytes, stored.contentType);
        try {
          const made = await db.transaction(async (tx) => {
            const row = await ownEditable(request, requestId, tx, reader);
            const [{ n } = { n: 0 }] = await tx
              .select({ n: count() })
              .from(reimbursementReceipts)
              .where(
                and(
                  eq(reimbursementReceipts.workspaceId, workspaceId),
                  eq(reimbursementReceipts.requestId, row.id),
                ),
              );
            if (n >= REIMBURSEMENT_RECEIPTS_MAX) {
              throw ApiError.conflict(
                `A request keeps at most ${REIMBURSEMENT_RECEIPTS_MAX} receipts`,
                'too_many',
              );
            }
            const [created] = await tx
              .insert(reimbursementReceipts)
              .values({
                workspaceId,
                requestId: row.id,
                uploaderId: user.id,
                storageKey: key,
                contentType: stored.contentType,
                bytes: stored.bytes.byteLength,
                width: stored.width,
                height: stored.height,
                name: stored.name,
              })
              .returning();
            await recordAudit(tx, auditActor(request), {
              workspaceId,
              entityType: 'reimbursement',
              entityId: row.id,
              eventType: 'reimbursement.receipt_added',
              payload: { contentType: stored.contentType, bytes: stored.bytes.byteLength },
            });
            return created!;
          });
          return shape(contracts['reimbursements.addReceipt'], { receipt: receiptView(made) });
        } catch (error) {
          // Refused under the lock or failed: no row points at the file, so nothing else would delete it.
          await discardUpload(storage, key, request.log);
          throw error;
        }
      });
    },
  );

  serve(
    app,
    contracts['reimbursements.removeReceipt'],
    { preHandler: reading },
    async (request, { params: { requestId, receiptId } }) => {
      const { workspaceId } = currentMembership(request);
      if (!isUuid(receiptId)) throw ApiError.notFound('Receipt not found');
      const reader = await readerOf(request);
      await db.transaction(async (tx) => {
        // Locked, so a submit cannot pass between this check and the delete.
        const row = await ownEditable(request, requestId, tx, reader);
        const where = and(
          eq(reimbursementReceipts.id, receiptId),
          eq(reimbursementReceipts.requestId, row.id),
          eq(reimbursementReceipts.workspaceId, workspaceId),
        )!;
        // Queued with the delete, so the file goes even if storage is down right now.
        await queueReceiptPurge(tx, where);
        const gone = await tx
          .delete(reimbursementReceipts)
          .where(where)
          .returning({ contentType: reimbursementReceipts.contentType });
        if (gone.length === 0) throw ApiError.notFound('Receipt not found');
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'reimbursement',
          entityId: row.id,
          eventType: 'reimbursement.receipt_removed',
          payload: { contentType: gone[0]!.contentType },
        });
      });
      return undefined;
    },
  );

  /**
   * The receipt itself, streamed, to whoever may read its request: an
   * image shown in place, a PDF downloaded under its name. Anyone else
   * gets the same 404 a missing id gets.
   */
  app.get(
    '/workspaces/:workspaceId/reimbursements/:requestId/receipts/:receiptId',
    { preHandler: reading },
    async (request, reply) => {
      const { workspaceId } = currentMembership(request);
      const { requestId, receiptId } = request.params as { requestId: string; receiptId: string };
      const row = await requestFor(db, workspaceId, requestId, await readerOf(request));
      if (!isUuid(receiptId)) throw ApiError.notFound('Receipt not found');
      const [receipt] = await db
        .select()
        .from(reimbursementReceipts)
        .where(
          and(
            eq(reimbursementReceipts.id, receiptId),
            eq(reimbursementReceipts.requestId, row.id),
            eq(reimbursementReceipts.workspaceId, workspaceId),
          ),
        );
      if (!receipt) throw ApiError.notFound('Receipt not found');
      const object = await storage.open(receipt.storageKey);
      if (!object) throw ApiError.notFound('Receipt not found');
      return reply
        .header('content-type', receipt.contentType)
        .header('content-length', String(object.size))
        .header(
          'content-disposition',
          receipt.name
            ? downloadDisposition(receipt.name)
            : `inline; filename="receipt-${receipt.id}"`,
        )
        .header('cache-control', 'no-store')
        .header('vary', 'Cookie')
        .header('x-content-type-options', 'nosniff')
        .header('content-security-policy', IMAGE_CSP)
        .header('cross-origin-resource-policy', 'same-site')
        .send(object.stream);
    },
  );
}
