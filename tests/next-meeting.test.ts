import { describe, expect, test } from 'bun:test';
import { nextMeeting } from '@robis/web/lib/next-meeting.ts';

const at = (h: number, m = 0) => new Date(2026, 11, 14, h, m);
const meeting = (id: string, start: Date, durationMinutes = 30) => ({
  id,
  title: id,
  startsAt: start.toISOString(),
  durationMinutes,
});

describe('the meeting worth a line in the top bar', () => {
  test('none today, or none within the hour: nothing', () => {
    expect(nextMeeting([], at(9))).toBeNull();
    expect(nextMeeting([meeting('later', at(11))], at(9))).toBeNull();
    expect(nextMeeting([meeting('over', at(8), 30)], at(9))).toBeNull();
  });

  test('one starting within the hour, with how far off', () => {
    expect(nextMeeting([meeting('standup', at(9, 12))], at(9))).toMatchObject({
      state: 'soon',
      minutesAway: 12,
      meeting: { id: 'standup' },
    });
  });

  test('one under way comes first, with the minutes left', () => {
    const result = nextMeeting(
      [meeting('soon', at(9, 30)), meeting('review', at(8, 45), 60)],
      at(9, 10),
    );
    expect(result).toMatchObject({ state: 'now', minutesLeft: 35, meeting: { id: 'review' } });
  });

  test('of two starting soon, the earlier; of two overlapping, the one begun last', () => {
    expect(nextMeeting([meeting('b', at(9, 40)), meeting('a', at(9, 20))], at(9))?.meeting.id).toBe(
      'a',
    );
    expect(
      nextMeeting([meeting('long', at(8), 180), meeting('short', at(9), 30)], at(9, 5))?.meeting.id,
    ).toBe('short');
  });
});
