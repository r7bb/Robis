import { describeEvent, valueLabel } from './audit-events.ts';
import type { Locale } from './i18n/locales.ts';
import { translate } from './i18n/translate.ts';

/**
 * A burst of changes read as one line: neighbours by one hand, of one kind,
 * each within this long of the next. Issue history folds by the same gap.
 */
export const FOLD_GAP_MS = 10 * 60_000;

/** The kinds a burst folds; anything else says something of its own each time. */
const FOLDS = new Set(['issue.updated', 'issue.status_changed']);

type Foldable = {
  actorId: string | null;
  actorKind: string;
  entityId: string;
  eventType: string;
  payload: Record<string, unknown>;
  createdAt: Date | string;
};

/** A run of events read as one line: the newest gives the time, the oldest where it began. */
export type ActivityFold<E extends Foldable = Foldable> = { newest: E; oldest: E; count: number };

const time = (event: Foldable) => new Date(event.createdAt).getTime();

function joins(last: Foldable, next: Foldable): boolean {
  return (
    FOLDS.has(next.eventType) &&
    next.eventType === last.eventType &&
    next.entityId === last.entityId &&
    next.actorKind === last.actorKind &&
    next.actorId === last.actorId &&
    time(last) - time(next) <= FOLD_GAP_MS
  );
}

/**
 * Folds the workspace's activity, newest first as it is read, so a run of
 * edits or moves one person made to one issue reads as one line. The trail
 * itself is untouched: this is only how it is shown, with the count said.
 */
export function foldActivity<E extends Foldable>(events: readonly E[]): ActivityFold<E>[] {
  const folds: ActivityFold<E>[] = [];
  for (const event of events) {
    const run = folds.at(-1);
    if (run && joins(run.oldest, event)) {
      folds[folds.length - 1] = { ...run, oldest: event, count: run.count + 1 };
    } else {
      folds.push({ newest: event, oldest: event, count: 1 });
    }
  }
  return folds;
}

function foldedMove({ newest, oldest, count }: ActivityFold, locale: Locale): string {
  const from = oldest.payload.from;
  const to = newest.payload.to;
  if (from !== to) {
    const line = describeEvent(newest.eventType, { ...newest.payload, from }, locale);
    return translate(locale, 'audit.fold.moves', { line, count });
  }
  // "moved WR-1 from todo to todo" would read as a slip; say it came back.
  const issue =
    typeof newest.payload.key === 'string'
      ? newest.payload.key
      : translate(locale, 'audit.anIssue');
  // An empty stored status stays empty, as it always read; a missing one is unknown.
  const status = to === '' ? '' : valueLabel(typeof to === 'string' ? to : undefined, locale);
  return translate(locale, 'audit.fold.movedBack', { issue, count, status });
}

/**
 * The words after the actor's name for a fold, in the reader's language; a
 * lone event reads as `describeEvent` has it.
 */
export function describeFold(fold: ActivityFold, locale: Locale = 'en'): string {
  const { newest, count } = fold;
  const line = describeEvent(newest.eventType, newest.payload, locale);
  if (count === 1) return line;
  if (newest.eventType === 'issue.status_changed') return foldedMove(fold, locale);
  return translate(locale, 'audit.fold.times', { line, count });
}

/** Lines the Activity page shows at first, and adds each time more are asked for. */
export const ACTIVITY_PAGE = 20;

/** How many lines Show more would add: a page's worth, or what is left of the kept trail. */
export function moreToShow(total: number, shown: number): number {
  return Math.max(0, Math.min(ACTIVITY_PAGE, total - shown));
}
