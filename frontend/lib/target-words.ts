import { type IssuePriority, type TargetMark, targetSpan } from '@robis/shared';
import { dateFormat } from './i18n/format.ts';

/** Made when asked, so it follows the language chosen since the page loaded. */
const whenOf = (by: Date) =>
  dateFormat({
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(by);

const PRIORITY_WORDS: Record<IssuePriority, string> = {
  URGENT: 'urgent',
  HIGH: 'high priority',
  MEDIUM: 'medium priority',
  LOW: 'low priority',
  NONE: 'unprioritised',
};

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/** "3h" or "25m": the time left, short enough for a card. */
function shortLeft(ms: number): string {
  if (ms >= HOUR_MS) return `${Math.floor(ms / HOUR_MS)}h`;
  return `${Math.max(1, Math.ceil(ms / MINUTE_MS))}m`;
}

/**
 * A resolve target's mark in words: "Past target" or "Target in 3h" to see,
 * and the whole of it on hover and read aloud.
 */
export function targetChip(
  mark: TargetMark,
  priority: IssuePriority,
  now: Date = new Date(),
): { text: string; title: string } {
  const when = whenOf(mark.by);
  const rule = `${PRIORITY_WORDS[priority]} issues here are resolved within ${targetSpan(mark.hours)}`;
  if (mark.state === 'past') {
    return { text: 'Past target', title: `Past its target of ${when}: ${rule}` };
  }
  return {
    text: `Target in ${shortLeft(mark.by.getTime() - now.getTime())}`,
    title: `Resolve by ${when}: ${rule}`,
  };
}

/** The target on the issue page: "Resolve by Fri 9 Jan, 14:00", or how long past it is. */
export function targetLine(by: Date, now: Date = new Date()): string {
  const when = whenOf(by);
  const over = now.getTime() - by.getTime();
  if (over <= 0) return `Resolve by ${when}`;
  if (over < HOUR_MS) return `Past its target of ${when}, just now`;
  const hours = Math.floor(over / HOUR_MS);
  if (hours < 48)
    return `Past its target of ${when}, by ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  return `Past its target of ${when}, by ${Math.floor(hours / 24)} days`;
}
