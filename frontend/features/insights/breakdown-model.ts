import type {
  BreakdownMeasure,
  BreakdownPeriod,
  BreakdownSlice,
  contracts,
  IssuePriority,
  ResponseOf,
} from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { noPriorityLabel, priorityLabel } from '../../lib/priority-names.ts';
import { counted, durationLabel, words } from './flow-model.ts';

/**
 * Break it down as the Insights page words it: pure, so what each row says
 * and how long its bar is are tested without a browser. Every value is
 * printed beside its bar; the bar only shows it against the largest.
 */

export type Breakdown = ResponseOf<(typeof contracts)['insights.breakdown']>;
export type BreakdownRow = Breakdown['rows'][number];

export const breakdownKey = (
  workspaceId: string,
  measure: BreakdownMeasure,
  slice: BreakdownSlice,
  period: string,
  projectId?: string,
) => ['insights-breakdown', workspaceId, measure, slice, period, projectId ?? 'all'] as const;

export const MEASURE_NAMES: Record<BreakdownMeasure, MessageKey> = {
  open: 'insights.breakdown.measure.open',
  done: 'insights.breakdown.measure.done',
  cycle: 'insights.breakdown.measure.cycle',
};

export const PERIOD_NAMES: Record<BreakdownPeriod, MessageKey> = {
  '2w': 'insights.breakdown.period.2w',
  '4w': 'insights.breakdown.period.4w',
  '12w': 'insights.breakdown.period.12w',
};

export const SLICE_NAMES: Record<BreakdownSlice, MessageKey> = {
  label: 'insights.breakdown.slice.label',
  priority: 'insights.breakdown.slice.priority',
  assignee: 'insights.breakdown.slice.assignee',
  board: 'insights.breakdown.slice.board',
};

/** What the row of issues in no slice is called, slice by slice. */
const NONE_NAMES: Record<Exclude<BreakdownSlice, 'priority'>, MessageKey> = {
  label: 'insights.breakdown.none.label',
  assignee: 'insights.breakdown.none.assignee',
  board: 'insights.breakdown.none.board',
};

/** A row's name: the label, person or board, the priority, "No label", or "Other". */
export function rowName(
  row: BreakdownRow,
  slice: BreakdownSlice,
  otherSlices: number,
  locale: Locale = 'en',
): string {
  if (row.bucket === 'other') return counted(locale, 'insights.breakdown.other', otherSlices);
  if (slice === 'priority') {
    return row.bucket === 'none' || row.key === null
      ? noPriorityLabel(locale)
      : priorityLabel(row.key as IssuePriority, locale);
  }
  if (row.bucket === 'none') return words(locale, NONE_NAMES[slice]);
  return row.name ?? '';
}

/** A row's value as printed: a count, a median, or "too few" below the sample. */
export function valueText(row: BreakdownRow, measure: BreakdownMeasure, locale: Locale = 'en') {
  if (row.value === null) return words(locale, 'insights.breakdown.tooFew');
  if (measure === 'cycle') return durationLabel(row.value, locale);
  return new Intl.NumberFormat(locale).format(row.value);
}

/** Under a cycle-time row, how many timed issues its median is from. */
export function rowNote(row: BreakdownRow, measure: BreakdownMeasure, locale: Locale = 'en') {
  return measure === 'cycle' ? counted(locale, 'insights.breakdown.from', row.issues) : null;
}

/** The shortest bar a row with any value gets, so it never reads as nothing. */
const MIN_BAR_SHARE = 0.02;

/** The bar's length as a share of the largest value, 0 to 1. */
export function barShare(row: BreakdownRow, rows: readonly BreakdownRow[]): number {
  if (row.value === null || row.value <= 0) return 0;
  const largest = Math.max(...rows.map((r) => r.value ?? 0));
  return Math.max(MIN_BAR_SHARE, row.value / largest);
}
