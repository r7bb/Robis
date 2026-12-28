import { describe, expect, test } from 'bun:test';
import {
  DECISION_TITLE_MAX,
  mayActOnRetro,
  type RetroAction,
  retroColumns,
  retroDecisionTitle,
  retroIssueTitle,
} from '@robis/shared';
import { lastEnded } from '@robis/web/features/cycles/cycle-days.ts';

/**
 * Retrospectives, without a server: who may do what, open and closed, the
 * order cards stand in their columns, and the titles a card becomes.
 */

const person = (role: 'OWNER' | 'ADMIN' | 'MEMBER' | 'GUEST') => ({
  role,
  agent: false,
  observer: false,
});
const ACTIONS: RetroAction[] = ['read', 'write', 'close', 'make_issue', 'make_decision'];
const allowed = (actor: Parameters<typeof mayActOnRetro>[0], closed = false) =>
  ACTIONS.filter((action) => mayActOnRetro(actor, closed, action));

describe('who may act on a retrospective', () => {
  test('a member does everything while it is open', () => {
    expect(allowed(person('MEMBER'))).toEqual(ACTIONS);
    expect(allowed(person('OWNER'))).toEqual(ACTIONS);
  });

  test('a guest reads, and nothing more', () => {
    expect(allowed(person('GUEST'))).toEqual(['read']);
  });

  test('closed, it is read only, for everyone', () => {
    expect(allowed(person('ADMIN'), true)).toEqual(['read']);
    expect(allowed(person('MEMBER'), true)).toEqual(['read']);
  });

  test('an agent reads; a course team’s observer sees none of it', () => {
    expect(allowed({ role: 'MEMBER', agent: true, observer: false })).toEqual(['read']);
    expect(allowed({ role: 'GUEST', agent: false, observer: true })).toEqual([]);
  });
});

describe('the cards in their columns', () => {
  test('most +1s first, then oldest, each in its own column', () => {
    const cards = [
      { id: 'a', column: 'went_well' as const, votes: 1, createdAt: '2026-12-01T10:00:00Z' },
      { id: 'b', column: 'went_well' as const, votes: 3, createdAt: '2026-12-01T11:00:00Z' },
      { id: 'c', column: 'try_next' as const, votes: 0, createdAt: '2026-12-01T09:00:00Z' },
      { id: 'd', column: 'went_well' as const, votes: 1, createdAt: '2026-12-01T09:30:00Z' },
      { id: 'e', column: 'went_badly' as const, votes: 0, createdAt: '2026-12-01T09:00:00Z' },
    ];
    const columns = retroColumns(cards);
    expect(columns.went_well.map((card) => card.id)).toEqual(['b', 'd', 'a']);
    expect(columns.went_badly.map((card) => card.id)).toEqual(['e']);
    expect(columns.try_next.map((card) => card.id)).toEqual(['c']);
    // The cards given are left as they were.
    expect(cards.map((card) => card.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  test('no cards, three empty columns', () => {
    expect(retroColumns([])).toEqual({ went_well: [], went_badly: [], try_next: [] });
  });
});

describe('what a card becomes', () => {
  test('its words on one line, cut to fit with an ellipsis', () => {
    expect(retroIssueTitle('  Fewer\nmeetings  ')).toBe('Fewer meetings');
    const long = 'Pair on the release checklist '.repeat(10);
    const title = retroDecisionTitle(long);
    expect(title.length).toBeLessThanOrEqual(DECISION_TITLE_MAX);
    expect(title.endsWith('…')).toBe(true);
    expect(retroIssueTitle(long).length).toBeLessThanOrEqual(200);
  });
});

describe('the cycle a board looks back on', () => {
  test('the one that ended last before today; none while none has ended', () => {
    const cycles = [
      { name: 'One', endsOn: '2026-11-14' },
      { name: 'Two', endsOn: '2026-11-28' },
      { name: 'Three', endsOn: '2026-12-12' },
    ];
    expect(lastEnded(cycles, '2026-12-01')?.name).toBe('Two');
    expect(lastEnded(cycles, '2026-12-13')?.name).toBe('Three');
    // Ending today, it has not ended yet.
    expect(lastEnded(cycles, '2026-11-14')).toBeNull();
    expect(lastEnded([], '2026-12-01')).toBeNull();
  });
});
