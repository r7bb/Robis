import type { MediaStorage } from '@robis/storage';
import type { FastifyBaseLogger } from 'fastify';

/**
 * Delete a file that was stored for a write which then failed. No row
 * points at it, so nothing else would ever delete it: if this delete fails
 * too, the key is logged, so the orphan can be found and removed by hand,
 * and the request still answers with the error that caused it.
 */
export async function discardUpload(
  storage: MediaStorage,
  key: string,
  log: FastifyBaseLogger,
): Promise<void> {
  await storage.delete(key).catch((error: unknown) => {
    log.warn({ err: error, key }, 'upload not discarded: the file is left in storage');
  });
}
