import { type Executor, meetingPaperReads, meetingPapers } from '@robis/database';
import { count, eq } from 'drizzle-orm';

/**
 * Meetings' papers in a workspace export: each paper whose document the
 * export holds, in order, with how many people marked it as read. Who
 * read it stays out, as the app never lists them either: it shows each
 * reader only their own mark and everyone the count.
 */
export async function meetingPaperRows(
  db: Executor,
  workspaceId: string,
  keptDoc: (row: { documentId: string }) => boolean,
) {
  const reads = await db
    .select({
      meetingId: meetingPaperReads.meetingId,
      documentId: meetingPaperReads.documentId,
      readers: count(),
    })
    .from(meetingPaperReads)
    .where(eq(meetingPaperReads.workspaceId, workspaceId))
    .groupBy(meetingPaperReads.meetingId, meetingPaperReads.documentId);
  const readCount = new Map(
    reads.map((row) => [`${row.meetingId}:${row.documentId}`, row.readers]),
  );
  const papers = await db
    .select()
    .from(meetingPapers)
    .where(eq(meetingPapers.workspaceId, workspaceId));
  return {
    // The version the words were sent with is a hash of them: of no use to a reader, so left out.
    'meeting-papers.jsonl': papers.filter(keptDoc).map(({ sentTextHash: _, ...row }) => ({
      ...row,
      readCount: readCount.get(`${row.meetingId}:${row.documentId}`) ?? 0,
    })),
  };
}
