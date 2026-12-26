import { describe, expect, test } from 'bun:test';
import {
  type BoardLink,
  dependencyWarning,
  isFinished,
  type LinkedBoardFacts,
  milestoneDays,
  type ServerEvent,
  scopesOf,
  wouldLoop,
} from '@robis/shared';
import {
  boardsToLink,
  type LinkedBoard,
  warningLine,
  warningLines,
} from '@robis/web/features/projects/dependency-words.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { staleKeys } from '@robis/web/lib/realtime-events.ts';

/**
 * Board dependencies without a database: a link that would close a loop is
 * caught however far round; a board's milestones give its days; and the
 * warning about a board waited on comes only from what the app can tell.
 */

const link = (blockedId: string, blockerId: string): BoardLink => ({ blockerId, blockedId });

describe('wouldLoop', () => {
  test('a board never waits on itself', () => {
    expect(wouldLoop([], 'a', 'a')).toBe(true);
  });

  test('a first link, or one beside others, makes no loop', () => {
    expect(wouldLoop([], 'b', 'a')).toBe(false);
    expect(wouldLoop([link('a', 'b'), link('c', 'b')], 'c', 'a')).toBe(false);
  });

  test('waiting on a board that already waits on you is a loop', () => {
    // a waits on b; now b would wait on a.
    expect(wouldLoop([link('a', 'b')], 'a', 'b')).toBe(true);
  });

  test('a loop however far round is caught', () => {
    // a waits on b, b on c, c on d: d waiting on a closes it.
    const chain = [link('a', 'b'), link('b', 'c'), link('c', 'd')];
    expect(wouldLoop(chain, 'a', 'd')).toBe(true);
    // a waiting on d as well only adds a second path, not a loop.
    expect(wouldLoop(chain, 'd', 'a')).toBe(false);
  });

  test('a tangle that already has a loop in it still ends', () => {
    const tangle = [link('x', 'y'), link('y', 'x'), link('a', 'x')];
    expect(wouldLoop(tangle, 'a', 'b')).toBe(false);
    expect(wouldLoop(tangle, 'x', 'q')).toBe(false);
  });
});

describe('milestoneDays', () => {
  test('nothing with no milestones, or none with a day', () => {
    expect(milestoneDays([])).toEqual({ nextOn: null, lastOn: null, firstOpenOn: null });
    expect(milestoneDays([{ targetOn: null, total: 3, done: 1 }])).toEqual({
      nextOn: null,
      lastOn: null,
      firstOpenOn: null,
    });
  });

  test('a reached milestone says nothing; an empty one is still ahead but has nothing open', () => {
    const days = milestoneDays([
      { targetOn: '2027-01-10', total: 2, done: 2 },
      { targetOn: '2027-02-01', total: 0, done: 0 },
      { targetOn: '2027-03-01', total: 4, done: 1 },
      { targetOn: '2027-01-20', total: 1, done: 0 },
    ]);
    expect(days).toEqual({
      nextOn: '2027-01-20',
      lastOn: '2027-03-01',
      firstOpenOn: '2027-01-20',
    });
  });
});

const board = (facts: Partial<LinkedBoardFacts> = {}): LinkedBoardFacts => ({
  archived: false,
  totalIssues: 5,
  openIssues: 3,
  health: null,
  lastOn: null,
  firstOpenOn: null,
  ...facts,
});

const TODAY = '2027-01-15';

describe('isFinished', () => {
  test('archived, or every issue closed, is finished; no issues yet is not', () => {
    expect(isFinished(board({ archived: true }))).toBe(true);
    expect(isFinished(board({ openIssues: 0 }))).toBe(true);
    expect(isFinished(board({ totalIssues: 0, openIssues: 0 }))).toBe(false);
    expect(isFinished(board())).toBe(false);
  });
});

describe('dependencyWarning', () => {
  test('nothing to say with no days and no bad health', () => {
    expect(dependencyWarning(board(), null, TODAY)).toBeNull();
    expect(dependencyWarning(board({ health: 'at_risk' }), null, TODAY)).toBeNull();
  });

  test('a milestone past its day with work open comes first', () => {
    const late = board({ firstOpenOn: '2027-01-10', lastOn: '2027-03-01', health: 'off_track' });
    expect(dependencyWarning(late, '2027-02-01', TODAY)).toEqual({
      kind: 'overdue',
      day: '2027-01-10',
    });
    // Today itself is not past.
    expect(dependencyWarning(board({ firstOpenOn: TODAY }), null, TODAY)).toBeNull();
  });

  test('finishing after this board’s next milestone warns; on or before it does not', () => {
    const after = board({ lastOn: '2027-03-01' });
    expect(dependencyWarning(after, '2027-02-01', TODAY)).toEqual({
      kind: 'after',
      day: '2027-03-01',
      ours: '2027-02-01',
    });
    expect(dependencyWarning(after, '2027-03-01', TODAY)).toBeNull();
    // With no day of our own there is nothing to compare.
    expect(dependencyWarning(after, null, TODAY)).toBeNull();
  });

  test('off track says so when the days do not', () => {
    expect(dependencyWarning(board({ health: 'off_track' }), null, TODAY)).toEqual({
      kind: 'off_track',
    });
  });

  test('a finished or archived board never warns', () => {
    const late = { firstOpenOn: '2027-01-01', health: 'off_track' as const };
    expect(dependencyWarning(board({ ...late, archived: true }), null, TODAY)).toBeNull();
    expect(dependencyWarning(board({ ...late, openIssues: 0 }), null, TODAY)).toBeNull();
  });
});

describe('words', () => {
  const day = (d: string) => `<${d}>`;

  test('each warning in a sentence, in English and Spanish', () => {
    expect(warningLine('Brand', null)).toBeNull();
    expect(warningLine('Brand', { kind: 'overdue', day: '2027-01-10' }, 'en', day)).toBe(
      'Brand has a milestone past its day (<2027-01-10>).',
    );
    expect(
      warningLine('Brand', { kind: 'after', day: '2027-03-01', ours: '2027-02-01' }, 'en', day),
    ).toBe('Brand aims to finish <2027-03-01>, after this board’s next milestone (<2027-02-01>).');
    expect(warningLine('Brand', { kind: 'off_track' }, 'es', day)).toBe(
      'Brand dice que va desviado.',
    );
  });

  test('only the boards that look late get a line', () => {
    const linked = (id: string, facts: Partial<LinkedBoardFacts>): LinkedBoard => ({
      id,
      key: id.toUpperCase(),
      name: id,
      healthAt: null,
      ...board(facts),
    });
    const lines = warningLines(
      [linked('calm', {}), linked('late', { health: 'off_track' })],
      null,
      TODAY,
      'en',
      day,
    );
    expect(lines).toEqual([{ id: 'late', line: 'late says it is off track.' }]);
  });

  test('the picker leaves out this board and those already linked, archived ones last', () => {
    const boards = [
      { id: 'self', name: 'Self', archived: false },
      { id: 'old', name: 'Attic', archived: true },
      { id: 'b', name: 'brand', archived: false },
      { id: 'w', name: 'Website', archived: false },
      { id: 'h', name: 'Held', archived: false },
      { id: 'a', name: 'App', archived: false },
    ];
    const linked = {
      waitsOn: [{ id: 'w' }],
      holdingUp: [{ id: 'h' }],
    } as unknown as Parameters<typeof boardsToLink>[2];
    expect(boardsToLink(boards, 'self', linked).map((b) => b.id)).toEqual(['a', 'b', 'old']);
  });

  test('the trail says which board waits on which', () => {
    expect(
      describeEvent('project.dependency_added', { blocked: 'Website', blocker: 'Brand' }),
    ).toBe('made the board Website wait on the board Brand');
    expect(describeEvent('project.dependency_removed', {}, 'es')).toBe(
      'hizo que un tablero deje de esperar a un tablero',
    );
  });
});

describe('live', () => {
  const changed: ServerEvent = {
    type: 'dependency.changed',
    workspaceId: 'w1',
    blockerId: 'b',
    blockedId: 'a',
    actorId: 'u',
  };

  test('a link changed refreshes every open board’s links and the initiatives', () => {
    expect(staleKeys(changed)).toEqual([
      ['board-dependencies', 'w1'],
      ['initiatives', 'w1'],
    ]);
    expect(scopesOf(changed)).toEqual(['workspace']);
  });
});
