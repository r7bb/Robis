import {
  RESOLUTION_OPEN_DEFAULT_DAYS,
  RESOLUTION_OPEN_MAX_MS,
  RESOLUTION_OPEN_MIN_MS,
  type ResolutionAnswer,
  type ResolutionCounts,
  type ResolutionState,
} from '@robis/shared';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import type { PluralKey } from '../../lib/i18n/translate.ts';
import { toLocalInputValue } from '../../lib/time.ts';

/**
 * Written resolutions on the page, without React: the count line's parts,
 * the closing time the form starts at and allows, and the words for each
 * answer and state.
 */

const DAY_MS = 24 * 3_600_000;

/**
 * The parts of the count line, in order: agrees always, the rest only
 * when there are any ("3 agree, 1 to answer" before "of 5 seats").
 */
export function countParts(counts: ResolutionCounts): { key: PluralKey; count: number }[] {
  const parts: { key: PluralKey; count: number }[] = [
    { key: 'resolutions.count.agree', count: counts.agree },
    { key: 'resolutions.count.disagree', count: counts.disagree },
    { key: 'resolutions.count.abstain', count: counts.abstain },
    { key: 'resolutions.count.declared', count: counts.declared },
    { key: 'resolutions.count.waiting', count: counts.waiting },
  ];
  return parts.filter((part, index) => index === 0 || part.count > 0);
}

/** The form's closing time to start from: a week on, to the minute, as the input wants it. */
export function defaultClosing(now: Date): string {
  return toLocalInputValue(new Date(now.getTime() + RESOLUTION_OPEN_DEFAULT_DAYS * DAY_MS));
}

/** The earliest and latest closing times the form offers, from `now`. */
export function closingBounds(now: Date): { min: string; max: string } {
  return {
    min: toLocalInputValue(new Date(now.getTime() + RESOLUTION_OPEN_MIN_MS)),
    max: toLocalInputValue(new Date(now.getTime() + RESOLUTION_OPEN_MAX_MS)),
  };
}

export const ANSWER_WORDS: Record<ResolutionAnswer, MessageKey> = {
  agree: 'resolutions.answer.agree',
  disagree: 'resolutions.answer.disagree',
  abstain: 'resolutions.answer.abstain',
};

export const STATE_WORDS: Record<ResolutionState, MessageKey> = {
  open: 'resolutions.state.open',
  passed: 'resolutions.state.passed',
  failed: 'resolutions.state.failed',
  withdrawn: 'resolutions.state.withdrawn',
  lapsed: 'resolutions.state.lapsed',
};
