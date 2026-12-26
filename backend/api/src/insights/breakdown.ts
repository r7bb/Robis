import { BREAKDOWN_TOP, type BreakdownMeasure, INSIGHT_MIN_SAMPLE } from '@robis/shared';
import { medianOf } from './flow.ts';

/**
 * Break it down (Insights): one measure by one slice, as a ranked list.
 * Pure, so the ranking and the Other bucket are checked without a database
 * (tests/insights-breakdown-model.test.ts).
 *
 * The rules, as the page states them:
 * - An issue counts in every slice it is in: one with two labels counts
 *   under each, so the rows can add up to more than the issues counted.
 * - The issues in no slice (no label, no priority, nobody assigned) are a
 *   row of their own, ranked with the rest and never folded away.
 * - Past the top slices the rest are one row, Other, with each issue in it
 *   counted once and, for cycle time, its median taken over those issues.
 * - Cycle time counts only issues with a recorded start, and a row with
 *   fewer than the minimum sample shows its count and no median.
 */

/** One issue in one slice; a null key is the issues in no slice. */
export type SliceEntry = { issueId: string; key: string | null; name: string | null };

export type BreakdownRow = {
  bucket: 'item' | 'none' | 'other';
  key: string | null;
  name: string | null;
  issues: number;
  value: number | null;
};

export type Breakdown = { total: number; otherSlices: number; rows: BreakdownRow[] };

type Group = { key: string | null; name: string | null; issueIds: Set<string> };

function groupsOf(entries: readonly SliceEntry[]): Group[] {
  const groups = new Map<string | null, Group>();
  for (const { issueId, key, name } of entries) {
    const group = groups.get(key) ?? { key, name, issueIds: new Set<string>() };
    group.issueIds.add(issueId);
    groups.set(key, group);
  }
  return [...groups.values()];
}

/** A row's issues and value: a count, or the median of the timed ones. */
function measured(
  issueIds: Iterable<string>,
  measure: BreakdownMeasure,
  seconds: ReadonlyMap<string, number>,
): { issues: number; value: number | null } {
  const ids = [...issueIds];
  if (measure !== 'cycle') return { issues: ids.length, value: ids.length };
  const timed = ids.map((id) => seconds.get(id)).filter((s): s is number => s !== undefined);
  return {
    issues: timed.length,
    value: timed.length < INSIGHT_MIN_SAMPLE ? null : medianOf(timed),
  };
}

/**
 * Largest value first, rows with none after; then more issues; then the
 * issues in no slice after the named ones; then by name.
 */
function compareRows(a: BreakdownRow, b: BreakdownRow): number {
  if (a.value !== b.value) {
    if (a.value === null) return 1;
    if (b.value === null) return -1;
    return b.value - a.value;
  }
  if (a.issues !== b.issues) return b.issues - a.issues;
  if (a.bucket !== b.bucket) return a.bucket === 'none' ? 1 : -1;
  return (a.name ?? a.key ?? '').localeCompare(b.name ?? b.key ?? '');
}

/**
 * The ranked rows: the top `top` slices by name, the issues in no slice
 * wherever they rank, and the rest added up as Other at the end. For cycle
 * time, `seconds` holds each timed issue's; an issue without one is left
 * out of every row.
 */
export function breakdownOf(
  entries: readonly SliceEntry[],
  measure: BreakdownMeasure,
  seconds: ReadonlyMap<string, number> = new Map(),
  top: number = BREAKDOWN_TOP,
): Breakdown {
  const counted =
    measure === 'cycle' ? entries.filter((entry) => seconds.has(entry.issueId)) : entries;
  const ranked = groupsOf(counted)
    .map((group) => ({
      group,
      row: {
        bucket: group.key === null ? ('none' as const) : ('item' as const),
        key: group.key,
        name: group.name,
        ...measured(group.issueIds, measure, seconds),
      },
    }))
    .sort((a, b) => compareRows(a.row, b.row));

  const rows: BreakdownRow[] = [];
  const folded: Group[] = [];
  let named = 0;
  for (const { group, row } of ranked) {
    if (row.bucket === 'none') rows.push(row);
    else if (named < top) {
      rows.push(row);
      named += 1;
    } else folded.push(group);
  }
  if (folded.length > 0) {
    const issueIds = new Set(folded.flatMap((group) => [...group.issueIds]));
    rows.push({ bucket: 'other', key: null, name: null, ...measured(issueIds, measure, seconds) });
  }
  return {
    total: new Set(counted.map((entry) => entry.issueId)).size,
    otherSlices: folded.length,
    rows,
  };
}
