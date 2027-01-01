import { type Executor, meetingPapers, type Tx } from '@robis/database';
import { and, eq, isNotNull } from 'drizzle-orm';
import { currentVersions } from '../document-confirmations/store.ts';

/**
 * The version of each paper's words (a sha256 of its text) as the people
 * asked last heard of it: kept on its row when the papers are sent, and
 * again when they are told it changed. A paper added after sending has
 * none, so it is never shown as changed since sent.
 */

type MeetingAt = { workspaceId: string; meetingId: string };

const onMeeting = ({ workspaceId, meetingId }: MeetingAt) =>
  and(eq(meetingPapers.workspaceId, workspaceId), eq(meetingPapers.meetingId, meetingId));

/** Keep the words as they are now of every paper on the meeting, whoever may open it. */
export async function recordSentVersions(tx: Tx, at: MeetingAt): Promise<void> {
  const papers = await tx
    .select({ documentId: meetingPapers.documentId })
    .from(meetingPapers)
    .where(onMeeting(at));
  const versions = await currentVersions(
    tx,
    papers.map((paper) => paper.documentId),
  );
  for (const [documentId, version] of versions) {
    await setSentVersion(tx, { ...at, documentId }, version);
  }
}

/** Keep `version` as the words the people asked last heard of for one paper. */
export async function setSentVersion(
  tx: Tx,
  paper: MeetingAt & { documentId: string },
  version: string,
): Promise<void> {
  await tx
    .update(meetingPapers)
    .set({ sentTextHash: version })
    .where(and(onMeeting(paper), eq(meetingPapers.documentId, paper.documentId)));
}

/** The kept version of each paper on the meeting that has one, by document. */
export async function sentVersions(db: Executor, at: MeetingAt): Promise<Map<string, string>> {
  const rows = await db
    .select({ documentId: meetingPapers.documentId, sentTextHash: meetingPapers.sentTextHash })
    .from(meetingPapers)
    .where(and(onMeeting(at), isNotNull(meetingPapers.sentTextHash)));
  return new Map(
    rows.flatMap(({ documentId, sentTextHash }) =>
      sentTextHash === null ? [] : [[documentId, sentTextHash] as const],
    ),
  );
}
