import { describe, expect, test } from 'bun:test';
import {
  addPick,
  busyTimes,
  freeTimeText,
  mergeSlots,
  removePick,
  slotOfSpan,
  slotOfTimes,
  slotText,
} from '@robis/web/features/calendar/free-time.ts';

/** Picking open time in the week and copying it as one line for someone else. */

const at = (iso: string) => new Date(iso).getTime();
const slot = (from: string, to: string) => ({ start: at(from), end: at(to) });
const meeting = (startsAt: string, minutes: number) => ({ start: new Date(startsAt), minutes });
// Monday 21 December 2026, early, so the week's picks are still ahead.
const EARLY = at('2026-12-21T00:00:00Z');

describe('merging picks', () => {
  test('joins picks that overlap or touch, in time order', () => {
    const merged = mergeSlots([
      slot('2026-12-22T15:00Z', '2026-12-22T16:00Z'),
      slot('2026-12-22T14:00Z', '2026-12-22T15:00Z'),
      slot('2026-12-23T10:00Z', '2026-12-23T11:00Z'),
      slot('2026-12-23T10:30Z', '2026-12-23T12:00Z'),
    ]);
    expect(merged).toEqual([
      slot('2026-12-22T14:00Z', '2026-12-22T16:00Z'),
      slot('2026-12-23T10:00Z', '2026-12-23T12:00Z'),
    ]);
  });

  test('keeps apart picks with a gap between them, and drops empty ones', () => {
    const apart = [
      slot('2026-12-22T09:00Z', '2026-12-22T10:00Z'),
      slot('2026-12-22T10:15Z', '2026-12-22T11:00Z'),
    ];
    expect(mergeSlots([...apart, slot('2026-12-22T12:00Z', '2026-12-22T12:00Z')])).toEqual(apart);
  });

  test('a pick inside another adds nothing, and the input is left as it was', () => {
    const input = [
      slot('2026-12-22T09:00Z', '2026-12-22T12:00Z'),
      slot('2026-12-22T10:00Z', '2026-12-22T11:00Z'),
    ];
    const copy = structuredClone(input);
    expect(mergeSlots(input)).toEqual([slot('2026-12-22T09:00Z', '2026-12-22T12:00Z')]);
    expect(input).toEqual(copy);
  });

  test('adding a pick next to one already there makes one', () => {
    const first = addPick([], slot('2026-12-22T14:00Z', '2026-12-22T15:00Z'), [], EARLY);
    const second = addPick(first.slots, slot('2026-12-22T15:00Z', '2026-12-22T16:00Z'), [], EARLY);
    expect(second.outcome).toBe('added');
    expect(second.slots).toEqual([slot('2026-12-22T14:00Z', '2026-12-22T16:00Z')]);
  });

  test('removing a pick leaves the others', () => {
    const picks = [
      slot('2026-12-22T09:00Z', '2026-12-22T10:00Z'),
      slot('2026-12-23T09:00Z', '2026-12-23T10:00Z'),
    ];
    expect(removePick(picks, 0)).toEqual([picks[1]!]);
    expect(picks).toHaveLength(2);
  });
});

describe('keeping picks clear of meetings', () => {
  test('a pick with a meeting in the middle is trimmed to the free parts either side', () => {
    const result = addPick(
      [],
      slot('2026-12-22T09:00Z', '2026-12-22T12:00Z'),
      [meeting('2026-12-22T10:00Z', 60)],
      EARLY,
    );
    expect(result.outcome).toBe('trimmed');
    expect(result.slots).toEqual([
      slot('2026-12-22T09:00Z', '2026-12-22T10:00Z'),
      slot('2026-12-22T11:00Z', '2026-12-22T12:00Z'),
    ]);
  });

  test('a pick overlapping the start of a meeting is cut at the meeting', () => {
    const result = addPick(
      [],
      slot('2026-12-22T13:00Z', '2026-12-22T15:00Z'),
      [meeting('2026-12-22T14:30Z', 60)],
      EARLY,
    );
    expect(result.outcome).toBe('trimmed');
    expect(result.slots).toEqual([slot('2026-12-22T13:00Z', '2026-12-22T14:30Z')]);
  });

  test('a pick wholly inside a meeting is refused and the picks stay as they were', () => {
    const before = [slot('2026-12-23T09:00Z', '2026-12-23T10:00Z')];
    const result = addPick(
      before,
      slot('2026-12-22T10:15Z', '2026-12-22T10:45Z'),
      [meeting('2026-12-22T10:00Z', 60)],
      EARLY,
    );
    expect(result.outcome).toBe('taken');
    expect(result.slots).toEqual(before);
  });

  test('slivers shorter than a quarter hour are not offered', () => {
    const result = addPick(
      [],
      slot('2026-12-22T10:00Z', '2026-12-22T11:00Z'),
      [meeting('2026-12-22T10:10Z', 45)],
      EARLY,
    );
    expect(result.outcome).toBe('taken');
  });

  test('back-to-back meetings count as one stretch of busy time', () => {
    const result = addPick(
      [],
      slot('2026-12-22T09:00Z', '2026-12-22T13:00Z'),
      [meeting('2026-12-22T10:00Z', 60), meeting('2026-12-22T11:00Z', 60)],
      EARLY,
    );
    expect(result.slots).toEqual([
      slot('2026-12-22T09:00Z', '2026-12-22T10:00Z'),
      slot('2026-12-22T12:00Z', '2026-12-22T13:00Z'),
    ]);
  });

  test('time already gone is refused, or trimmed off when the pick runs on past now', () => {
    const now = at('2026-12-22T12:00Z');
    expect(addPick([], slot('2026-12-22T09:00Z', '2026-12-22T10:00Z'), [], now).outcome).toBe(
      'past',
    );
    const runsOn = addPick([], slot('2026-12-22T11:00Z', '2026-12-22T14:00Z'), [], now);
    expect(runsOn.outcome).toBe('trimmed');
    expect(runsOn.slots).toEqual([slot('2026-12-22T12:00Z', '2026-12-22T14:00Z')]);
  });

  test('only meetings you are in and have not turned down take your time', () => {
    const listed = (myResponse: 'pending' | 'yes' | 'no' | 'maybe' | null) => ({
      startsAt: '2026-12-22T10:00:00Z',
      durationMinutes: 30,
      myResponse,
    });
    const busy = busyTimes([
      listed('yes'),
      listed('maybe'),
      listed('pending'),
      listed('no'),
      listed(null),
    ]);
    expect(busy).toHaveLength(3);
    expect(busy[0]).toEqual(meeting('2026-12-22T10:00:00Z', 30));
  });
});

describe('the copied line', () => {
  test('says each pick by weekday on a 24 hour clock, with the zone at the end', () => {
    const text = freeTimeText(
      [
        slot('2026-12-23T10:00Z', '2026-12-23T11:00Z'),
        slot('2026-12-22T14:00Z', '2026-12-22T16:00Z'),
      ],
      'Europe/London',
    );
    expect(text).toBe('Tue 14:00 to 16:00, Wed 10:00 to 11:00 (Europe/London)');
  });

  test('is written in the zone given, which can move the day', () => {
    const picks = [slot('2026-12-22T19:00Z', '2026-12-22T21:00Z')];
    expect(freeTimeText(picks, 'America/New_York')).toBe('Tue 14:00 to 16:00 (America/New York)');
    // Half past midnight on Wednesday in India, five and a half hours ahead.
    expect(freeTimeText(picks, 'Asia/Kolkata')).toBe('Wed 00:30 to 02:30 (Asia/Kolkata)');
  });

  test('a pick across midnight names both days', () => {
    expect(slotText(slot('2026-12-22T23:00Z', '2026-12-23T01:00Z'), 'Europe/London')).toBe(
      'Tue 23:00 to Wed 01:00',
    );
  });

  test('two picks either side of midnight join into one across it', () => {
    const text = freeTimeText(
      [
        slot('2026-12-22T22:00Z', '2026-12-23T00:00Z'),
        slot('2026-12-23T00:00Z', '2026-12-23T01:30Z'),
      ],
      'UTC',
    );
    expect(text).toBe('Tue 22:00 to Wed 01:30 (UTC)');
  });

  test('a pick ending at midnight ends at 24:00, not that morning', () => {
    expect(slotText(slot('2026-12-22T22:00Z', '2026-12-23T00:00Z'), 'UTC')).toBe(
      'Tue 22:00 to 24:00',
    );
  });

  test('days carry their date when the picks cover more than a week', () => {
    const text = freeTimeText(
      [
        slot('2026-12-22T14:00Z', '2026-12-22T15:00Z'),
        slot('2026-12-29T14:00Z', '2026-12-29T15:00Z'),
      ],
      'UTC',
    );
    expect(text).toBe('Tue 22 Dec 14:00 to 15:00, Tue 29 Dec 14:00 to 15:00 (UTC)');
  });

  test('is written in the page’s own words when it gives them', () => {
    const text = freeTimeText([slot('2026-12-22T14:00Z', '2026-12-22T15:00Z')], 'UTC', {
      day: () => 'mar',
      span: (start, end) => `${start} a ${end}`,
    });
    expect(text).toBe('mar 14:00 a 15:00 (UTC)');
  });

  test('is empty when nothing is picked', () => {
    expect(freeTimeText([], 'UTC')).toBe('');
  });
});

describe('picking by keyboard', () => {
  const tuesday = { year: 2026, month: 12, day: 22, hour: 0, minute: 0 };

  test('a day and two times make a slot in the zone', () => {
    expect(slotOfTimes(tuesday, '14:00', '16:00', 'Europe/London')).toEqual(
      slot('2026-12-22T14:00Z', '2026-12-22T16:00Z'),
    );
    expect(slotOfTimes(tuesday, '09:00', '10:30', 'America/New_York')).toEqual(
      slot('2026-12-22T14:00Z', '2026-12-22T15:30Z'),
    );
  });

  test('an end of 00:00 or 24:00 is that night’s midnight', () => {
    const late = slot('2026-12-22T22:00Z', '2026-12-23T00:00Z');
    expect(slotOfTimes(tuesday, '22:00', '00:00', 'UTC')).toEqual(late);
    expect(slotOfTimes(tuesday, '22:00', '24:00', 'UTC')).toEqual(late);
  });

  test('an end before the start, or a time that cannot be read, makes nothing', () => {
    expect(slotOfTimes(tuesday, '16:00', '14:00', 'UTC')).toBeNull();
    expect(slotOfTimes(tuesday, '14:00', '14:00', 'UTC')).toBeNull();
    expect(slotOfTimes(tuesday, '', '14:00', 'UTC')).toBeNull();
    expect(slotOfTimes(tuesday, '25:00', '26:00', 'UTC')).toBeNull();
  });

  test('a day the clocks go back on is measured as it really is', () => {
    // London leaves summer time at 02:00 on 25 October 2026.
    const change = { year: 2026, month: 10, day: 25, hour: 0, minute: 0 };
    const whole = slotOfTimes(change, '00:00', '00:00', 'Europe/London');
    expect(whole).not.toBeNull();
    expect((whole!.end - whole!.start) / 3_600_000).toBe(25);
  });

  test('a drawn span becomes a slot of the same length', () => {
    expect(slotOfSpan({ start: new Date('2026-12-22T14:00Z'), minutes: 90 })).toEqual(
      slot('2026-12-22T14:00Z', '2026-12-22T15:30Z'),
    );
  });
});
