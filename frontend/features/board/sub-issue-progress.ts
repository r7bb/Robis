import type { IssueStatus } from '@robis/shared';

/**
 * How far each parent issue's sub-issues on this board have got: how many
 * are done, of how many. A cancelled one is not counted either way, as it
 * will never be done and is no longer work to do. No React here.
 */

export type Progress = { done: number; total: number };

export function subIssueProgress(
  cards: readonly { parentId?: string | null; status: IssueStatus }[],
): Map<string, Progress> {
  const progress = new Map<string, Progress>();
  for (const card of cards) {
    if (!card.parentId || card.status === 'CANCELED') continue;
    const now = progress.get(card.parentId) ?? { done: 0, total: 0 };
    progress.set(card.parentId, {
      done: now.done + (card.status === 'DONE' ? 1 : 0),
      total: now.total + 1,
    });
  }
  return progress;
}
