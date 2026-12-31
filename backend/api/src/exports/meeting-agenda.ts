import { type Executor, meetingAgendaItems } from '@robis/database';
import { asc, eq } from 'drizzle-orm';

/**
 * Meetings' agendas in a workspace export: every item, in order. An item
 * whose document the export leaves out (a private board's, say) keeps its
 * place with no document named.
 */
export async function meetingAgendaRows(
  db: Executor,
  workspaceId: string,
  heldDocIds: ReadonlySet<string>,
) {
  const items = await db
    .select()
    .from(meetingAgendaItems)
    .where(eq(meetingAgendaItems.workspaceId, workspaceId))
    .orderBy(asc(meetingAgendaItems.meetingId), asc(meetingAgendaItems.position));
  return {
    'meeting-agenda.jsonl': items.map((item) => ({
      ...item,
      documentId: item.documentId && heldDocIds.has(item.documentId) ? item.documentId : null,
    })),
  };
}
