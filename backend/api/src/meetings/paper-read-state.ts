/**
 * Whether a meeting paper's reads still stand for its words as they are
 * now. A read keeps the version (`textHash`) of the words it was marked
 * for; once the words change it goes stale: its reader sees the paper as
 * changed since they read it, and it drops out of the count until they
 * mark it again. A read kept before versions were (a null version) stands.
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
