import { describe, expect, test } from 'bun:test';
import {
  boardsToAdd,
  healthParts,
  healthSummary,
  isPastTarget,
  progressShare,
  progressWords,
  sortInitiatives,
  targetLine,
} from '@robis/web/features/initiatives/initiative-model.ts';

/**
 * How the initiative pages say an initiative: its progress in numbers and
 * words, how its boards are going, its day, the list's order and which
 * boards can still be added.
 */

const WORDS = {
  on_track: 'on track',
  at_risk: 'at risk',
  off_track: 'off track',
  none: 'with no recent update',
} as const;

describe('progress', () => {
  test('a share of closed out of all, rounded down so it is never 100 too soon', () => {
    expect(progressShare(0, 0)).toBe(0);
    expect(progressShare(3, 4)).toBe(75);
    expect(progressShare(199, 200)).toBe(99);
    expect(progressShare(5, 5)).toBe(100);
    expect(progressShare(1, 3)).toBe(33);
  });

  test('written out with its numbers, one issue said as one', () => {
    expect(progressWords(12, 30)).toBe('12 of 30 issues closed');
    expect(progressWords(1, 1)).toBe('1 of 1 issue closed');
    expect(progressWords(0, 0)).toBe('No issues yet');
  });
});

describe('health', () => {
  test('said in order, leaving out what no board said', () => {
    const counts = { on_track: 2, at_risk: 1, off_track: 0, none: 1 };
    expect(healthSummary(counts, WORDS)).toBe('2 on track, 1 at risk, 1 with no recent update');
    expect(healthParts(counts).map((part) => part.health)).toEqual(['on_track', 'at_risk', 'none']);
  });

  test('nothing to say for an initiative without boards', () => {
    expect(healthSummary({ on_track: 0, at_risk: 0, off_track: 0, none: 0 }, WORDS)).toBe('');
  });
});

describe('the day it is aimed at', () => {
  const today = '2026-12-26';

  test('no day set, or aimed at a day in words', () => {
    expect(targetLine({ targetOn: null, status: 'active' }, today)).toBe('No day set');
    expect(targetLine({ targetOn: '2027-01-05', status: 'active' }, today)).toMatch(/^Aimed at /);
  });

  test('a day gone while still to finish is past; a finished one is not', () => {
    expect(isPastTarget({ targetOn: '2026-12-20', status: 'active' }, today)).toBe(true);
    expect(isPastTarget({ targetOn: '2026-12-20', status: 'planned' }, today)).toBe(true);
    expect(isPastTarget({ targetOn: '2026-12-20', status: 'done' }, today)).toBe(false);
    expect(isPastTarget({ targetOn: '2026-12-26', status: 'active' }, today)).toBe(false);
    expect(targetLine({ targetOn: '2026-12-20', status: 'active' }, today)).toMatch(/, now past$/);
  });
});

describe('order', () => {
  test('under way first, then soonest day, days before none, then by name', () => {
    const list = [
      { name: 'Zeta', status: 'done' as const, targetOn: null },
      { name: 'beta', status: 'active' as const, targetOn: null },
      { name: 'Alpha', status: 'active' as const, targetOn: null },
      { name: 'Later', status: 'active' as const, targetOn: '2027-03-01' },
      { name: 'Sooner', status: 'active' as const, targetOn: '2027-01-01' },
      { name: 'Next', status: 'planned' as const, targetOn: '2026-01-01' },
      { name: 'Gone', status: 'dropped' as const, targetOn: '2026-01-01' },
    ];
    const sorted = sortInitiatives(list);
    expect(sorted.map((one) => one.name)).toEqual([
      'Sooner',
      'Later',
      'Alpha',
      'beta',
      'Next',
      'Zeta',
      'Gone',
    ]);
    // A new list: the one given is as it was.
    expect(list[0]?.name).toBe('Zeta');
  });
});

describe('boards to add', () => {
  test('neither archived nor in it already, by name', () => {
    const boards = [
      { id: '1', name: 'Web', archived: false },
      { id: '2', name: 'api', archived: false },
      { id: '3', name: 'Old', archived: true },
      { id: '4', name: 'Mobile', archived: false },
    ];
    expect(boardsToAdd(boards, [{ id: '4' }]).map((board) => board.name)).toEqual(['api', 'Web']);
  });
});
