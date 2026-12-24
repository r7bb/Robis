/**
 * When this tab last asked the server to change something, so a live event
 * can be told apart: one that lands just after a change sent from here is
 * most likely this tab's own, and one that lands with nothing sent from here
 * came from somewhere else (another tab, window or device). Only the time is
 * kept, in this tab's memory, never what was sent.
 */

const READS = new Set(['GET', 'HEAD', 'OPTIONS']);

let lastWriteAt = Number.NEGATIVE_INFINITY;

/** Whether a request with this method asks the server to change something. */
export function isWrite(method: string): boolean {
  return !READS.has(method.toUpperCase());
}

/** Notes a request as it goes out and as its answer comes back. */
export function noteRequest(method: string, at: number = Date.now()): void {
  if (isWrite(method)) lastWriteAt = at;
}

/** When this tab last sent a change, or minus infinity if it never has. */
export function lastOwnWriteAt(): number {
  return lastWriteAt;
}
