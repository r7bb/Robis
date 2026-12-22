import { describe, expect, test } from 'bun:test';
import { reachLine } from '@robis/web/features/account/token-reach.ts';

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
