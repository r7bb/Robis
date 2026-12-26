import { describe, expect, test } from 'bun:test';
import { type BoardStanding, emptyRollUp, rollUpInitiatives } from '@robis/shared';

/**
 * An initiative's numbers added up from its boards': boards counted once
 * each, closed and total issues summed, and each board's latest health
 * counted, with a board that said nothing lately as none.
 */

const standings = new Map<string, BoardStanding>([
  ['web', { issuesTotal: 10, issuesClosed: 4, health: 'on_track' }],
  ['app', { issuesTotal: 6, issuesClosed: 6, health: 'at_risk' }],
  ['ops', { issuesTotal: 3, issuesClosed: 0, health: null }],
]);

describe('rolling up an initiative', () => {
  test('sums issues across its boards and counts each board’s health', () => {
    // Arrange
    const links = [
      { initiativeId: 'launch', projectId: 'web' },
      { initiativeId: 'launch', projectId: 'app' },
      { initiativeId: 'launch', projectId: 'ops' },
    ];

    // Act
    const rolled = rollUpInitiatives(['launch'], links, standings);

    // Assert
    expect(rolled.get('launch')).toEqual({
      projectCount: 3,
      issuesTotal: 19,
      issuesClosed: 10,
      health: { on_track: 1, at_risk: 1, off_track: 0, none: 1 },
    });
  });

  test('a board under two initiatives counts in each, and once in each', () => {
    const links = [
      { initiativeId: 'a', projectId: 'web' },
      { initiativeId: 'a', projectId: 'web' },
      { initiativeId: 'b', projectId: 'web' },
      { initiativeId: 'b', projectId: 'app' },
    ];
    const rolled = rollUpInitiatives(['a', 'b'], links, standings);
    expect(rolled.get('a')).toMatchObject({ projectCount: 1, issuesTotal: 10, issuesClosed: 4 });
    expect(rolled.get('b')).toMatchObject({ projectCount: 2, issuesTotal: 16, issuesClosed: 10 });
  });

  test('an initiative with no boards is in the answer with nothing in it', () => {
    const rolled = rollUpInitiatives(['empty'], [], standings);
    expect(rolled.get('empty')).toEqual(emptyRollUp());
  });

  test('a board with no standing counts as empty with no recent health', () => {
    const rolled = rollUpInitiatives(
      ['x'],
      [{ initiativeId: 'x', projectId: 'unknown' }],
      standings,
    );
    expect(rolled.get('x')).toEqual({
      projectCount: 1,
      issuesTotal: 0,
      issuesClosed: 0,
      health: { on_track: 0, at_risk: 0, off_track: 0, none: 1 },
    });
  });

  test('links to initiatives not asked about are left out', () => {
    const rolled = rollUpInitiatives(['a'], [{ initiativeId: 'z', projectId: 'web' }], standings);
    expect([...rolled.keys()]).toEqual(['a']);
    expect(rolled.get('a')?.projectCount).toBe(0);
  });
});
