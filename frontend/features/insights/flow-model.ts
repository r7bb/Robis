import type { contracts, ResponseOf } from '@robis/shared';
import { dateFormat, formatNumber } from '../../lib/i18n/format.ts';
import type { Locale } from '../../lib/i18n/locales.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { type PluralKey, translate, translatePlural, type Vars } from '../../lib/i18n/translate.ts';
import { statusLabel } from '../../lib/status-names.ts';

/**
 * Cycle time and throughput as the Insights page words them (Phase 6):
 * pure, so what each card says is tested without a browser. Every figure
 * comes with the number of issues behind it, and below the minimum sample
 * the card says so in counts instead of drawing anything. Each takes the
 * reader's language (C9), English unless told.
 */

export type Flow = ResponseOf<(typeof contracts)['insights.flow']>;
export type ProjectFlow = Flow['projects'][number];
type CycleTime = NonNullable<ProjectFlow['cycleTime']>;

export const flowKey = (workspaceId: string) => ['insights-flow', workspaceId] as const;

const HOUR = 3600;
const DAY = 24 * HOUR;
const WEEK_MS = 7 * DAY * 1000;
/** Under two days reads better in hours; beyond, in days. */
const HOURS_UNTIL = 2 * DAY;
/** Below ten days a tenth of a day still means something. */
const TENTHS_UNTIL = 10 * DAY;

/** An English count with its noun, kept for the forecast, which still speaks English only. */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * A figure as the cards print it: plain in English, as it always was, and
 * with the locale's own decimal mark elsewhere ("2,5 días"), never grouped.
 */
function figure(locale: Locale): (n: number) => string {
  return locale === 'en' ? String : (n) => formatNumber(n, { useGrouping: false });
}

/** Words from the message files, with any figure in them printed as `figure` has it. */
export function words(locale: Locale, key: MessageKey, vars?: Vars): string {
  return translate(locale, key, vars, figure(locale));
}

/** A count in words, "1 hour", "3 hours", by the language's own plural rules. */
export function counted(locale: Locale, key: PluralKey, n: number, vars?: Vars): string {
  return translatePlural(locale, key, n, vars, figure(locale));
}

/** A span of time in the unit a person would say it in. */
export function durationLabel(seconds: number, locale: Locale = 'en'): string {
  if (seconds < HOUR) return words(locale, 'insights.underHour');
  if (seconds < HOURS_UNTIL) return counted(locale, 'insights.hours', Math.round(seconds / HOUR));
  const days = seconds / DAY;
  if (seconds < TENTHS_UNTIL) return counted(locale, 'insights.days', Math.round(days * 10) / 10);
  return counted(locale, 'insights.days', Math.round(days));
}

/**
 * The spread behind the median, in one sentence, worded so a quartile under
 * an hour never reads as "between under an hour and...".
 */
export function spreadSentence(cycle: CycleTime, locale: Locale = 'en'): string {
  if (cycle.p90Seconds < HOUR) return words(locale, 'insights.spread.allUnderHour');
  const half =
    cycle.p25Seconds < HOUR
      ? words(locale, 'insights.spread.threeQuarters', {
          time: durationLabel(cycle.p75Seconds, locale),
        })
      : words(locale, 'insights.spread.half', {
          low: durationLabel(cycle.p25Seconds, locale),
          high: durationLabel(cycle.p75Seconds, locale),
        });
  return words(locale, 'insights.spread.tail', {
    half,
    time: durationLabel(cycle.p90Seconds, locale),
  });
}

/** One week's count in words, for the bars' list and the bar under the pointer. */
export function weekLine(
  n: number,
  since: string | Date,
  index: number,
  locale: Locale = 'en',
): string {
  return words(locale, 'insights.week', { day: weekEnding(since, index), count: n });
}

/** Each week's count, said in words, for the bars' screen-reader list. */
export function weekLines(
  counts: readonly number[],
  since: string | Date,
  locale: Locale = 'en',
): string[] {
  return counts.map((n, i) => weekLine(n, since, i, locale));
}

/**
 * What the card says in place of a figure it does not have, or null when
 * it has them all. Counts first, then what would change it.
 */
export function sampleNote(
  project: ProjectFlow,
  flow: Pick<Flow, 'minSample' | 'weeks'>,
  locale: Locale = 'en',
) {
  const window = words(locale, 'insights.window', { count: flow.weeks });
  if (project.finished === 0) return words(locale, 'insights.nothingFinished', { window });
  if (project.throughput === null) {
    return words(locale, 'insights.tooFew', { min: flow.minSample, window });
  }
  if (project.cycleTime === null) {
    return words(locale, 'insights.fewStarts', {
      measured: project.measured,
      finished: project.finished,
      min: flow.minSample,
    });
  }
  return null;
}

/** Issues counted but not timed, said plainly, or null when every one was timed. */
export function untimedNote(project: ProjectFlow, locale: Locale = 'en'): string | null {
  const untimed = project.finished - project.measured;
  if (untimed === 0 || project.cycleTime === null) return null;
  return counted(locale, 'insights.untimed', untimed);
}

/** The last day of the `index`-th seven-day step after `since`. */
export function weekEnding(since: string | Date, index: number): string {
  const end = new Date(new Date(since).getTime() + (index + 1) * WEEK_MS - 1);
  return dateFormat({ day: 'numeric', month: 'short' }).format(end);
}

/** The bars' accessible summary: the total, and the last seven days. */
export function throughputLabel(counts: readonly number[], locale: Locale = 'en'): string {
  const total = counts.reduce((sum, n) => sum + n, 0);
  return counted(locale, 'insights.throughput', total, {
    weeks: counts.length,
    last: counts.at(-1) ?? 0,
  });
}

/** A status where work waits, and the median time finished issues spent there. */
export type WaitLine = { status: string; seconds: number };

/**
 * Where a project's finished work waited, in board order: in progress, then
 * in review, each only once enough issues spent time there to say.
 */
export function waitLines(project: ProjectFlow, locale: Locale = 'en'): WaitLine[] {
  const { inProgressSeconds, inReviewSeconds } = project.waits;
  return [
    ...(inProgressSeconds === null
      ? []
      : [{ status: statusLabel('IN_PROGRESS', locale), seconds: inProgressSeconds }]),
    ...(inReviewSeconds === null
      ? []
      : [{ status: statusLabel('IN_REVIEW', locale), seconds: inReviewSeconds }]),
  ];
}
