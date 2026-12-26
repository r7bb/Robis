import {
  type contracts,
  type DependencyWarning,
  dependencyWarning,
  type ResponseOf,
} from '@robis/shared';
import { dayLine } from '../../lib/i18n/format.ts';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';

/**
 * A board's dependencies in words, and the small sums behind its line:
 * the warning about a board it waits on, and which boards may be picked
 * to wait on. No React here, so it is tested on its own.
 */

export type Dependencies = ResponseOf<(typeof contracts)['boardDependencies.list']>;
export type LinkedBoard = Dependencies['waitsOn'][number];

/**
 * The warning about a board waited on, in a sentence, or null for none.
 * `sayDay` writes a calendar day in the reader's language; given, so a
 * test can pin it.
 */
export function warningLine(
  name: string,
  warning: DependencyWarning,
  locale: Locale = 'en',
  sayDay: (day: string) => string = dayLine,
): string | null {
  if (!warning) return null;
  switch (warning.kind) {
    case 'overdue':
      return translate(locale, 'dependency.warn.overdue', { name, day: sayDay(warning.day) });
    case 'after':
      return translate(locale, 'dependency.warn.after', {
        name,
        day: sayDay(warning.day),
        ours: sayDay(warning.ours),
      });
    case 'off_track':
      return translate(locale, 'dependency.warn.offTrack', { name });
  }
}

/** The warning about each board waited on that looks late, in a sentence; the rest left out. */
export function warningLines(
  waitsOn: readonly LinkedBoard[],
  nextOn: string | null,
  today: string,
  locale: Locale = 'en',
  sayDay: (day: string) => string = dayLine,
): { id: string; line: string }[] {
  return waitsOn.flatMap((board) => {
    const line = warningLine(board.name, dependencyWarning(board, nextOn, today), locale, sayDay);
    return line ? [{ id: board.id, line }] : [];
  });
}

/**
 * The boards this one may be set to wait on, by name: not itself, and not
 * one already linked to it either way round. Archived boards may be
 * picked, after the rest.
 */
export function boardsToLink<T extends { id: string; name: string; archived: boolean }>(
  boards: readonly T[],
  selfId: string,
  linked: Pick<Dependencies, 'waitsOn' | 'holdingUp'> | undefined,
): T[] {
  const taken = new Set([
    selfId,
    ...(linked?.waitsOn ?? []).map((board) => board.id),
    ...(linked?.holdingUp ?? []).map((board) => board.id),
  ]);
  return boards
    .filter((board) => !taken.has(board.id))
    .sort(
      (a, b) =>
        Number(a.archived) - Number(b.archived) ||
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
    );
}
