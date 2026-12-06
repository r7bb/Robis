import { type IssueStatus, WIP_LIMIT_MAX } from '@robis/shared';

/**
 * Work-in-progress limits: how many cards each column should hold at most.
 * No React here, so it is tested on its own.
 */

export type LimitState = 'none' | 'within' | 'at' | 'over';

/** Where a column stands against its limit; `none` without one. */
export function limitState(count: number, limit: number | undefined): LimitState {
  if (limit === undefined) return 'none';
  if (count > limit) return 'over';
  return count === limit ? 'at' : 'within';
}

/** The limits with one column's set, or cleared when `limit` is null; the limits given left as they were. */
export function withLimit(
  limits: Partial<Record<IssueStatus, number>>,
  status: IssueStatus,
  limit: number | null,
): Partial<Record<IssueStatus, number>> {
  const next = { ...limits };
  if (limit === null) delete next[status];
  else next[status] = limit;
  return next;
}

/** A limit as typed: a whole number from 1 up to the most; null for empty (no limit); undefined if not one. */
export function readLimit(typed: string): number | null | undefined {
  const text = typed.trim();
  if (text === '') return null;
  if (!/^\d+$/.test(text)) return undefined;
  const n = Number(text);
  return n >= 1 && n <= WIP_LIMIT_MAX ? n : undefined;
}
