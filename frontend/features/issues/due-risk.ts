import { isClosed } from '@robis/shared';

/**
 * A blocker due after the issue waiting on it: unless something moves, the
 * waiting issue cannot make its own day. Only an open blocker counts, and
 * only when both have a due day.
 */

export function dueAfterThis(
  blocker: { status: string; dueOn: string | null },
  ownDueOn: string | null | undefined,
): boolean {
  if (!blocker.dueOn || !ownDueOn || isClosed(blocker.status)) return false;
  return blocker.dueOn > ownDueOn;
}
