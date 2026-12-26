import { type HillChange, hillPhase, movedSince } from '@robis/shared';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';

/**
 * What the hill chart says in words, kept apart from the drawing so it is
 * tested without a browser: which side of the hill a dot is on, and how it
 * moved since last week.
 */

/** "Figuring it out" below the top, "Making it happen" from it on. */
export function phaseKey(position: number): MessageKey {
  return hillPhase(position) === 'uphill' ? 'hill.uphill' : 'hill.downhill';
}

/** The sentence for how a dot moved since last week, with its amount; null when it did not. */
export function changeLine(
  weekAgo: number | null,
  position: number | null,
): { key: MessageKey; by: number } | null {
  const change: HillChange = movedSince(weekAgo, position);
  switch (change.kind) {
    case 'new':
      return { key: 'hill.new', by: 0 };
    case 'forward':
      return { key: 'hill.forward', by: change.by };
    case 'back':
      return { key: 'hill.back', by: change.by };
    case 'still':
      return null;
  }
}

/** Whether to draw a ghost where the dot was a week ago: only when it stood elsewhere. */
export function showsGhost(weekAgo: number | null, position: number | null): boolean {
  const kind = movedSince(weekAgo, position).kind;
  return kind === 'forward' || kind === 'back';
}
