/**
 * Whether a meeting paper's reads still stand for its words as they are
 * now. A read keeps the version (`textHash`) of the words it was marked
 * for; once the words change it goes stale: its reader sees the paper as
 * changed since they read it, and it drops out of the count until they
 * mark it again. A read kept before versions were (a null version) stands.
 * In the same way, a paper whose words changed since they were sent shows
 * so to whoever may send them, until the people asked are told.
 */

/** Some people's reads of one paper, all for the same version of its words. */
export type PaperReads = { textHash: string | null; readers: number };

/** Whether a read of `readHash` stands for the words now; `currentHash` undefined means unknown. */
function readStands(readHash: string | null, currentHash: string | undefined): boolean {
  return readHash === null || currentHash === undefined || readHash === currentHash;
}

/**
 * The viewer's mark and the count on one paper: `mine` is the version the
 * viewer marked it read for (null when unknown), undefined when they have
 * not; `reads` is everyone's, by version.
 */
export function paperReadState(
  mine: string | null | undefined,
  reads: readonly PaperReads[],
  currentHash: string | undefined,
) {
  const changedSinceRead = mine !== undefined && !readStands(mine, currentHash);
  return {
    readByMe: mine !== undefined && !changedSinceRead,
    changedSinceRead,
    readCount: reads
      .filter((read) => readStands(read.textHash, currentHash))
      .reduce((sum, read) => sum + read.readers, 0),
  };
}

/**
 * Whether a paper's words changed since the people asked last heard of
 * them (`sentHash`, kept when the papers were sent or people were told it
 * changed): never for a paper with none kept (added after sending), nor
 * while the words now are unknown.
 */
export function changedSinceSent(
  sentHash: string | null | undefined,
  currentHash: string | undefined,
): boolean {
  return sentHash != null && currentHash !== undefined && sentHash !== currentHash;
}

/** How much of the words' version a change notice's key keeps: enough to tell versions apart. */
const CHANGED_KEY_VERSION_LENGTH = 16;

/** The key that tells the people asked of one version of a paper's words once. */
export function paperChangedKey(meetingId: string, documentId: string, version: string): string {
  return `meeting:${meetingId}:paper:${documentId}:changed:${version.slice(0, CHANGED_KEY_VERSION_LENGTH)}`;
}
