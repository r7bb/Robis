import type { contracts, ResponseOf } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { counted, words } from './flow-model.ts';

/**
 * System health as the Insights page words it (Phase 6): pure, so each
 * tile's figure and line are tested without a browser. A timing is only
 * known to within a bucket, so it reads "within 250 ms"; below the minimum
 * sample a tile gives its count in words instead of a figure. Each takes
 * the reader's language (C9), English unless told.
 */

export type Health = ResponseOf<(typeof contracts)['insights.health']>;
type Server = NonNullable<Health['server']>;
type Reading = Server['syncLag'];
type Acceptance = Health['suggestions']['duplicate'];

export const healthKey = (workspaceId: string) => ['insights-health', workspaceId] as const;

/** The figure and the line under it, for one tile. */
export type Tile = { figure: string | null; line: string };

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

/** A bucket edge in the unit a person would say it in. */
export function edgeLabel(ms: number, locale: Locale = 'en'): string {
  if (ms < SECOND) return words(locale, 'insights.ms', { count: ms });
  if (ms < MINUTE) return counted(locale, 'insights.seconds', ms / SECOND);
  if (ms < HOUR) return counted(locale, 'insights.minutes', ms / MINUTE);
  return counted(locale, 'insights.hours', ms / HOUR);
}

const within = (edge: { withinMs: number | null }, locale: Locale) =>
  edge.withinMs === null
    ? words(locale, 'insights.overDay')
    : words(locale, 'insights.within', { time: edgeLabel(edge.withinMs, locale) });

/** A timing tile: the median as the figure, the 95th percentile beneath. */
export function readingTile(
  reading: Reading,
  health: Pick<Health, 'hours' | 'minSample'>,
  locale: Locale = 'en',
): Tile {
  const window = words(locale, 'insights.hoursWindow', { count: health.hours });
  const timings = counted(locale, 'insights.timings', reading.count);
  if (reading.median === null || reading.p95 === null) {
    return {
      figure: null,
      line: words(locale, 'insights.readingFew', { timings, window, min: health.minSample }),
    };
  }
  const from = words(locale, 'insights.readingFrom', { timings, window });
  // In one bucket, the median says nothing the 95th percentile does not.
  const spread =
    reading.median.withinMs === reading.p95.withinMs
      ? words(locale, 'insights.nineteen', { within: within(reading.p95, locale) })
      : words(locale, 'insights.halfNineteen', {
          median: within(reading.median, locale),
          p95: within(reading.p95, locale),
        });
  return { figure: within(reading.median, locale), line: `${spread} ${from}` };
}

/** How long something has waited, roughly, in words. */
function waitedLabel(seconds: number, locale: Locale): string {
  if (seconds < 60) return counted(locale, 'insights.seconds', Math.round(seconds));
  if (seconds < 3600) return counted(locale, 'insights.minutes', Math.round(seconds / 60));
  return counted(locale, 'insights.hours', Math.round(seconds / 3600));
}

/** The job queue: what is due now, the oldest one's wait, and any dead letters. */
export function queueTile(queue: Server['queue'], locale: Locale = 'en'): Tile {
  const dead =
    queue.deadLetters === 0 ? '' : ` ${counted(locale, 'insights.dead', queue.deadLetters)}`;
  if (queue.due === 0 || queue.oldestDueSeconds === null) {
    return {
      figure: words(locale, 'insights.clear'),
      line: `${words(locale, 'insights.nothingWaiting')}${dead}`,
    };
  }
  return {
    figure: counted(locale, 'insights.due', queue.due),
    line: `${words(locale, 'insights.oldest', { time: waitedLabel(queue.oldestDueSeconds, locale) })}${dead}`,
  };
}

/** One kind of hint: how often it was used, once enough have been answered. */
export function acceptanceTile(
  acceptance: Acceptance,
  days: number,
  minSample: number,
  locale: Locale = 'en',
): Tile {
  const answered = acceptance.accepted + acceptance.dismissed;
  if (acceptance.rate === null) {
    return {
      figure: null,
      line: words(locale, 'insights.answersFew', {
        answers: counted(locale, 'insights.answers', answered),
        days,
        min: minSample,
      }),
    };
  }
  return {
    figure: words(locale, 'insights.used', { percent: Math.round(acceptance.rate * 100) }),
    line: words(locale, 'insights.usedLine', {
      used: acceptance.accepted,
      dismissed: acceptance.dismissed,
      days,
    }),
  };
}
