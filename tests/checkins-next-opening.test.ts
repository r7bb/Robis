import { describe, expect, test } from 'bun:test';
import { nextOpeningDay, roundWindow } from '@robis/shared';
import { nextOpening } from '@robis/web/features/checkins/next-opening.ts';

/**
 * "No round is open right now. The next one opens on Monday, December 28"
 * was read on that Monday (UI review 3, finding 4). The schedule was right:
 * a round opens at nine on the workspace's clock, and it was not yet nine.
 * The line now says when: later today, tomorrow, or a day, with the time,
 * on the reader's own clock.
 */

const weekly = (timeZone: string) => ({
  everyWeeks: 1,
  weekday: 1, // Monday
  timeZone,
  since: '2026-12-01',
});

/** When the next round opens, as the API now sends it. */
const opensAt = (timeZone: string, now: Date) =>
  roundWindow(nextOpeningDay(weekly(timeZone), now), timeZone).opensAt;

describe('the next round, worded for the reader', () => {
  for (const zone of ['Pacific/Auckland', 'America/Los_Angeles']) {
    describe(zone, () => {
      // Nine on Monday 28 December on that zone's clock.
      const nine = roundWindow('2026-12-28', zone).opensAt;
      const before = new Date(nine.getTime() - 60_000);
      const after = new Date(nine.getTime() + 60_000);

      test('a minute before nine on the opening day: later today', () => {
        const at = opensAt(zone, before);
        expect(at.getTime()).toBe(nine.getTime());
        expect(nextOpening(at, before, zone).when).toBe('today');
      });

      test('at nine the round is due, so the next one is a week on', () => {
        const at = opensAt(zone, nine);
        expect(at.getTime()).toBe(roundWindow('2027-01-04', zone).opensAt.getTime());
        expect(nextOpening(at, nine, zone)).toEqual({ when: 'day', day: '2027-01-04' });
      });

      test('a minute after nine: the next one is a week on, not today', () => {
        expect(nextOpening(opensAt(zone, after), after, zone).when).toBe('day');
      });

      test('the evening before: tomorrow', () => {
        const evening = new Date(nine.getTime() - 12 * 3_600_000);
        expect(nextOpening(opensAt(zone, evening), evening, zone).when).toBe('tomorrow');
      });
    });
  }

  test('today and tomorrow are the reader’s own, not the workspace’s', () => {
    // Nine in Auckland on Monday is Sunday afternoon in Los Angeles.
    const nine = roundWindow('2026-12-28', 'Pacific/Auckland').opensAt;
    const now = new Date(nine.getTime() - 3_600_000);
    expect(nextOpening(nine, now, 'Pacific/Auckland').when).toBe('today');
    expect(nextOpening(nine, now, 'America/Los_Angeles').when).toBe('today');
    // Twenty hours before, it is Saturday afternoon there: tomorrow, Sunday.
    expect(
      nextOpening(nine, new Date(nine.getTime() - 20 * 3_600_000), 'America/Los_Angeles'),
    ).toEqual({ when: 'tomorrow', day: '2026-12-27' });
  });
});
