import { type Executor, meetingAgendaItems } from '@robis/database';
import { asc, eq } from 'drizzle-orm';

/**
 * Meetings' agendas in a workspace export: every item, in order, with when
 * it started and ended in the meeting (null when it was not run). An item
 * whose document the export leaves out (a private board's, say) keeps its
 * place with no document named. A closed session item keeps everything,
 * with closed true: an export is for owners and admins (`workspace:export`).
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
