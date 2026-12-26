import { describe, expect, test } from 'bun:test';
import {
  type BoardWeekActivity,
  dayText,
  draftBody,
  draftOf,
  hasActivity,
  suggestHealth,
  untilNextLook,
} from '@robis/api/update-drafts-model';

/**
 * The weekly status draft, worked out from a board's week alone: the same
 * week always reads the same, with a suggested health and why.
 */

const none = { count: 0, issues: [] };
const quiet: BoardWeekActivity = {
  shipped: none,
  started: none,
  slipped: none,
  blocked: none,
  filed: 0,
  loggedMinutes: 0,
};
const issue = (key: string, title: string, dueOn: string | null = null) => ({ key, title, dueOn });
const counts = (shipped: number, slipped: number, blocked: number) => ({
  shipped,
  slipped,
  blocked,
  started: 0,
});

describe('suggested health', () => {
  test('on track when nothing slipped or is blocked', () => {
    expect(suggestHealth(counts(4, 0, 0))).toEqual({
      health: 'on_track',
      reason: '4 issues shipped, and nothing slipped or is blocked.',
    });
    expect(suggestHealth(counts(0, 0, 0))).toEqual({
      health: 'on_track',
      reason: 'Nothing slipped past its due day or is blocked.',
    });
  });

  test('at risk when anything slipped or is blocked, against what shipped', () => {
    expect(suggestHealth(counts(3, 1, 0))).toEqual({
      health: 'at_risk',
      reason: '1 issue slipped past its due day, against 3 shipped.',
    });
    expect(suggestHealth(counts(2, 0, 1))).toEqual({
      health: 'at_risk',
      reason: '1 issue is blocked, against 2 shipped.',
    });
    expect(suggestHealth(counts(5, 2, 2))).toEqual({
      health: 'at_risk',
      reason: '2 issues slipped past their due day and 2 are blocked, against 5 shipped.',
    });
    expect(suggestHealth(counts(0, 1, 0)).health).toBe('at_risk');
  });

  test('off track when three slipped, or nothing shipped while two are stuck', () => {
    expect(suggestHealth(counts(6, 3, 0))).toEqual({
      health: 'off_track',
      reason: '3 issues slipped past their due day, against 6 shipped.',
    });
    expect(suggestHealth(counts(0, 1, 1))).toEqual({
      health: 'off_track',
      reason: 'Nothing shipped, and 1 issue slipped past its due day and 1 is blocked.',
    });
    expect(suggestHealth(counts(0, 0, 2))).toEqual({
      health: 'off_track',
      reason: 'Nothing shipped, and 2 issues are blocked.',
    });
  });
});

describe('the draft', () => {
  test('a line for each kind of change, a few named, with due days on what slipped', () => {
    const week: BoardWeekActivity = {
      shipped: {
        count: 3,
        issues: [issue('WEB-12', 'Login page'), issue('WEB-15', 'Dark mode')],
      },
      started: { count: 1, issues: [issue('WEB-20', 'Payments')] },
      slipped: { count: 1, issues: [issue('WEB-9', 'Invoice export', '2026-12-10')] },
      blocked: { count: 1, issues: [issue('WEB-30', 'Sign in with Apple')] },
      filed: 6,
      loggedMinutes: 750,
    };
    expect(draftBody(week, '2026-12-14')).toBe(
      [
        'The seven days to 14 Dec.',
        [
          'Shipped (3): WEB-12 Login page · WEB-15 Dark mode · 1 more',
          'Started (1): WEB-20 Payments',
          'Slipped (1): WEB-9 Invoice export, due 10 Dec',
          'Blocked (1): WEB-30 Sign in with Apple',
        ].join('\n'),
        'Also 6 filed and 12h 30m logged.',
      ].join('\n\n'),
    );
    const draft = draftOf(week, '2026-12-14');
    expect(draft.counts).toEqual({ shipped: 3, slipped: 1, blocked: 1, started: 1 });
    expect(draft.health).toBe('at_risk');
  });

  test('the running cycle and releases due come after the week, on lines of their own', () => {
    const week: BoardWeekActivity = {
      ...quiet,
      shipped: { count: 1, issues: [issue('WEB-12', 'Login page')] },
      cycle: { name: 'Sprint 4', done: 6, planned: 10, endsOn: '2026-12-18' },
      releasesDue: [{ name: 'Release 2.1', targetOn: '2026-12-19', open: 3 }],
    };
    expect(draftBody(week, '2026-12-14')).toBe(
      [
        'The seven days to 14 Dec.',
        'Shipped (1): WEB-12 Login page',
        'Cycle: Sprint 4, 6 of 10 done, ends 18 Dec.\nDue: Release 2.1 on 19 Dec with 3 open here.',
      ].join('\n\n'),
    );
  });

  test('a quiet week says so, and has nothing to draft weekly', () => {
    expect(draftBody(quiet, '2026-01-05')).toBe(
      'The seven days to 5 Jan.\n\nA quiet week: nothing shipped, started, slipped or blocked.',
    );
    expect(hasActivity(quiet)).toBe(false);
    expect(hasActivity({ ...quiet, filed: 1 })).toBe(true);
    expect(hasActivity({ ...quiet, started: { count: 1, issues: [] } })).toBe(true);
  });

  test('a long title is cut, and the text never runs past an update’s length', () => {
    const long = 'A'.repeat(200);
    const body = draftBody(
      { ...quiet, shipped: { count: 1, issues: [issue('WEB-1', long)] } },
      '2026-12-14',
    );
    expect(body).toContain(`WEB-1 ${'A'.repeat(59)}…`);
    const many = Array.from({ length: 5 }, (_, n) => issue(`WEB-${n}`, long));
    const full = { count: 5, issues: many };
    const all = { ...quiet, shipped: full, started: full, slipped: full, blocked: full };
    expect(draftBody(all, '2026-12-14').length).toBeLessThanOrEqual(2000);
  });

  test('the hill shows as one compact line, each dot by its side of the hill', () => {
    const body = draftBody(
      {
        ...quiet,
        hill: [
          { name: 'Beta', position: 60 },
          { name: 'Launch', position: 20 },
        ],
      },
      '2026-12-14',
    );
    expect(body).toBe(
      [
        'The seven days to 14 Dec.',
        'A quiet week: nothing shipped, started, slipped or blocked.',
        'Hill: Beta, making it happen (60) · Launch, figuring it out (20).',
      ].join('\n\n'),
    );
    // Nothing on the hill, no line.
    expect(draftBody({ ...quiet, hill: [] }, '2026-12-14')).not.toContain('Hill:');
  });

  test('days read the same wherever they are read', () => {
    expect(dayText('2026-12-14')).toBe('14 Dec');
    expect(dayText('2027-01-01')).toBe('1 Jan');
  });
});

describe('the weekly look', () => {
  const HOUR = 3_600_000;
  test('next Monday at six, UTC, always ahead', () => {
    // Monday 14 December 2026, five in the morning: an hour to go.
    expect(untilNextLook(new Date('2026-12-14T05:00:00Z'))).toBe(HOUR);
    // At six exactly, the next is a week on.
    expect(untilNextLook(new Date('2026-12-14T06:00:00Z'))).toBe(7 * 24 * HOUR);
    // Sunday at six: a day to go.
    expect(untilNextLook(new Date('2026-12-13T06:00:00Z'))).toBe(24 * HOUR);
    // Wednesday at noon: four and three quarter days.
    expect(untilNextLook(new Date('2026-12-16T12:00:00Z'))).toBe(4 * 24 * HOUR + 18 * HOUR);
  });
});
