import {
  type BoardIssueJob,
  boardWatchers,
  enqueue,
  NOTIFY_BOARD_ISSUE_JOB,
  type Tx,
} from '@robis/database';
import { eq } from 'drizzle-orm';

/**
 * An issue just arrived on its board, filed straight onto it or accepted
 * from triage: queued with the change, so whoever watches the board hears
 * only if it sticks. A board nobody watches queues nothing. Who to tell, and
 * whether to say anything, is the worker's to read as things stand when it
 * runs.
 */
export async function queueBoardArrival(
  tx: Tx,
  { issueId, projectId, actorId }: { issueId: string; projectId: string; actorId: string },
) {
  const [watched] = await tx
    .select({ userId: boardWatchers.userId })
    .from(boardWatchers)
    .where(eq(boardWatchers.projectId, projectId))
    .limit(1);
  if (!watched) return;
  const job: BoardIssueJob = { issueId, actorId };
  await enqueue(tx, NOTIFY_BOARD_ISSUE_JOB, job);
}
