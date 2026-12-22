import { describe, expect, test } from 'bun:test';
import { reachLine, untilLine } from '@robis/web/features/account/token-reach.ts';

describe("where a token's line says it reaches", () => {
  const names = new Map([
    ['a', 'Engineering'],
    ['b', 'Design'],
  ]);

  test('every workspace when it is kept to none', () => {
    expect(reachLine(null, names)).toBe('every workspace');
  });

  test('names the workspaces it is kept to, in order', () => {
    expect(reachLine(['b', 'a'], names)).toBe('Design, Engineering');
  });

  test('counts, without naming, one not among yours', () => {
    expect(reachLine(['a', 'gone'], names)).toBe('Engineering, 1 you are not in');
  });

  test('says nothing while your workspaces are not known', () => {
    expect(reachLine(['a'], null)).toBeNull();
    expect(reachLine(null, null)).toBe('every workspace');
  });
});

describe('when a token line says it stops', () => {
  const now = new Date('2026-12-22T12:00:00Z');
  const at = (days: number) => new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
  const dateOf = (iso: string) => iso.slice(0, 10);

  test('a token that never stops is until revoked', () => {
    expect(untilLine(null, dateOf, now)).toEqual({ text: 'until revoked', soon: false });
  });

  test('more than a week away gives the date', () => {
    expect(untilLine(at(8), dateOf, now)).toEqual({ text: 'until 2026-12-30', soon: false });
  });

  test('within the week counts whole days left', () => {
    expect(untilLine(at(7), dateOf, now)).toEqual({ text: 'stops in 7 days', soon: true });
    expect(untilLine(at(1.5), dateOf, now)).toEqual({ text: 'stops in 1 day', soon: true });
    expect(untilLine(at(0.25), dateOf, now)).toEqual({ text: 'stops within a day', soon: true });
  });
});
