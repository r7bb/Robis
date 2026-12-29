import { type Database, publishDocumentUpdate, publishEvent } from '@robis/database';
import type { MinutesChanged } from './write.ts';

/** The name a correction's stored edit is announced under: no gateway's, so every gateway applies it. */
const API_INSTANCE = 'api';

/**
 * Once the transaction is done: open pages read the minutes (and their
 * document) again, and the gateways stop taking edits to an approved
 * document at once. A correction's edit is announced as any stored edit
 * is, so a gateway with the document open passes it to its readers.
 */
export async function tellMinutesChanged(
  db: Database,
  changed: MinutesChanged,
  told: { workspaceId: string; actorId: string },
): Promise<void> {
  if (changed.seq !== null) {
    await publishDocumentUpdate(db, {
      documentId: changed.documentId,
      seq: changed.seq,
      instanceId: API_INSTANCE,
    });
  }
  await publishEvent(db, {
    type: 'minutes.changed',
    workspaceId: told.workspaceId,
    meetingId: changed.meetingId,
    documentId: changed.documentId,
    actorId: told.actorId,
  });
}
