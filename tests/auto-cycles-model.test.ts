import { describe, expect, test } from 'bun:test';
import {
  type CycleSchedule,
  cycleSlot,
  cyclesToCreate,
  cycleWord,
  endedSinceOn,
  firstFreeDay,
  rolloverStep,
  type ServerEvent,
  shiftDay,
  spansOverlap,
  updateProjectSchema,
} from '@robis/shared';
import { concernsBoard, concernsIssue, staleKeys } from '@robis/web/lib/realtime-events.ts';

/**
 * Automatic cycles, planned without a database: the current cycle (or, in
 * a rest, the next) and N more are made, never on top of a cycle already
 * there, named on from the board's count; planning twice makes nothing
 * new; and an ended cycle's work moves to the one after it.
 */

/** Two-week cycles from Monday 7 December 2026, two kept ahead, no rest. */
const TWO_WEEKS: CycleSchedule = { weeks: 2, cooldownDays: 0, startsOn: '2026-12-07', ahead: 2 };

describe('the days of each cycle', () => {
  test('back to back with no rest, each the weeks long', () => {
    expect(cycleSlot(TWO_WEEKS, 0)).toEqual({ startsOn: '2026-12-07', endsOn: '2026-12-20' });
    expect(cycleSlot(TWO_WEEKS, 1)).toEqual({ startsOn: '2026-12-21', endsOn: '2027-01-03' });
  });

  test('a rest between them moves each start on by it', () => {
    const rested = { ...TWO_WEEKS, cooldownDays: 3 };
    expect(cycleSlot(rested, 1)).toEqual({ startsOn: '2026-12-24', endsOn: '2027-01-06' });
    expect(cycleSlot(rested, 2)).toEqual({ startsOn: '2027-01-10', endsOn: '2027-01-23' });
  });

  test('a day moved on crosses months, years and leap days', () => {
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDay('2028-02-28', 1)).toBe('2028-02-29');
    expect(shiftDay('2027-01-01', -1)).toBe('2026-12-31');
  });
});

describe('the cycles to make', () => {
  test('on a board with none: the current one and two ahead, numbered from one', () => {
    expect(cyclesToCreate(TWO_WEEKS, '2026-12-26', [], 'Cycle')).toEqual([
      { name: 'Cycle 1', startsOn: '2026-12-21', endsOn: '2027-01-03' },
      { name: 'Cycle 2', startsOn: '2027-01-04', endsOn: '2027-01-17' },
      { name: 'Cycle 3', startsOn: '2027-01-18', endsOn: '2027-01-31' },
    ]);
  });

  test('on the first and last day of a cycle, that cycle is the current one', () => {
    expect(cyclesToCreate(TWO_WEEKS, '2026-12-07', [], 'Cycle')[0]?.startsOn).toBe('2026-12-07');
    expect(cyclesToCreate(TWO_WEEKS, '2026-12-20', [], 'Cycle')[0]?.startsOn).toBe('2026-12-07');
  });

  test('before the first day: from the first cycle on', () => {
    const made = cyclesToCreate(TWO_WEEKS, '2026-11-30', [], 'Cycle');
    expect(made.map((cycle) => cycle.startsOn)).toEqual(['2026-12-07', '2026-12-21', '2027-01-04']);
  });

  test('during a rest: the next cycle and those after it', () => {
    const rested = { ...TWO_WEEKS, cooldownDays: 7 };
    // The first ends on 20 December; the next starts on the 28th.
    const made = cyclesToCreate(rested, '2026-12-23', [], 'Cycle');
    expect(made.map((cycle) => cycle.startsOn)).toEqual(['2026-12-28', '2027-01-18', '2027-02-08']);
  });

  test('a cycle planned by hand for today is the current one: only as many ahead as asked', () => {
    // Planned by hand over today; automatic ones start the day after it ends.
    const byHand = { startsOn: '2026-12-26', endsOn: '2027-01-08' };
    const after = { ...TWO_WEEKS, startsOn: '2027-01-09' };
    const made = cyclesToCreate(after, '2026-12-28', [byHand], 'Cycle');
    expect(made.map((cycle) => cycle.startsOn)).toEqual(['2027-01-09', '2027-01-23']);
    expect(made[0]?.name).toBe('Cycle 2');
  });

  test('as many ahead as asked', () => {
    expect(cyclesToCreate({ ...TWO_WEEKS, ahead: 1 }, '2026-12-26', [], 'Cycle')).toHaveLength(2);
    expect(cyclesToCreate({ ...TWO_WEEKS, ahead: 6 }, '2026-12-26', [], 'Cycle')).toHaveLength(7);
  });

  test('planning again with what was made makes nothing', () => {
    const made = cyclesToCreate(TWO_WEEKS, '2026-12-26', [], 'Cycle');
    expect(cyclesToCreate(TWO_WEEKS, '2026-12-26', made, 'Cycle')).toEqual([]);
  });

  test('a day later in the same cycle makes nothing; once it ends, one more is made', () => {
    const made = cyclesToCreate(TWO_WEEKS, '2026-12-26', [], 'Cycle');
    expect(cyclesToCreate(TWO_WEEKS, '2026-12-27', made, 'Cycle')).toEqual([]);
    expect(cyclesToCreate(TWO_WEEKS, '2027-01-04', made, 'Cycle')).toEqual([
      { name: 'Cycle 4', startsOn: '2027-02-01', endsOn: '2027-02-14' },
    ]);
  });

  test('never on top of a cycle planned by hand: that slot is left to it', () => {
    const byHand = { startsOn: '2027-01-10', endsOn: '2027-01-12' };
    const made = cyclesToCreate(TWO_WEEKS, '2026-12-26', [byHand], 'Cycle');
    expect(made).toEqual([
      { name: 'Cycle 2', startsOn: '2026-12-21', endsOn: '2027-01-03' },
      { name: 'Cycle 3', startsOn: '2027-01-18', endsOn: '2027-01-31' },
    ]);
    for (const cycle of made) expect(spansOverlap(cycle, byHand)).toBe(false);
  });

  test('named on from the board’s count of cycles, past ones included', () => {
    const past = [
      { startsOn: '2026-10-01', endsOn: '2026-10-14' },
      { startsOn: '2026-10-15', endsOn: '2026-10-28' },
    ];
    const made = cyclesToCreate({ ...TWO_WEEKS, ahead: 1 }, '2026-12-26', past, 'Ciclo');
    expect(made.map((cycle) => cycle.name)).toEqual(['Ciclo 3', 'Ciclo 4']);
  });

  test('in the language of whoever made the board, English otherwise', () => {
    expect(cycleWord('es')).toBe('Ciclo');
    expect(cycleWord('en')).toBe('Cycle');
    expect(cycleWord(null)).toBe('Cycle');
  });

  test('an eight-week cycle stays within the longest a cycle may be', () => {
    const long = cycleSlot({ ...TWO_WEEKS, weeks: 8 }, 0);
    expect(long.endsOn).toBe(shiftDay(long.startsOn, 55));
  });
});

describe('overlap, as the API refuses it', () => {
  test('sharing a single day is an overlap; the day after is not', () => {
    const a = { startsOn: '2026-12-07', endsOn: '2026-12-20' };
    expect(spansOverlap(a, { startsOn: '2026-12-20', endsOn: '2026-12-25' })).toBe(true);
    expect(spansOverlap(a, { startsOn: '2026-12-21', endsOn: '2026-12-25' })).toBe(false);
    expect(spansOverlap(a, { startsOn: '2026-12-01', endsOn: '2026-12-31' })).toBe(true);
  });
});

describe('the first day of a new schedule', () => {
  test('today, or the day after the last cycle not yet ended', () => {
    expect(firstFreeDay([], '2026-12-26')).toBe('2026-12-26');
    expect(firstFreeDay([{ endsOn: '2027-01-03' }], '2026-12-26')).toBe('2027-01-04');
  });
});

describe('where an ended cycle’s work goes', () => {
  const utc = { timeZone: 'UTC' };
  const one = { id: 'one', startsOn: '2026-12-07', endsOn: '2026-12-20', ...utc };
  const two = { id: 'two', startsOn: '2026-12-21', endsOn: '2027-01-03', ...utc };
  const three = { id: 'three', startsOn: '2027-01-04', endsOn: '2027-01-17', ...utc };
  /** Turned on well before any of them ended. */
  const LONG_ON = new Date('2026-12-01T09:00:00Z');

  test('nothing while none has ended', () => {
    expect(rolloverStep([one, two], '2026-12-15', LONG_ON)).toBeNull();
  });

  test('the one that ended last, to the first after it, whatever order they come in', () => {
    expect(rolloverStep([three, one, two], '2026-12-21', LONG_ON)).toEqual({ from: one, to: two });
    expect(rolloverStep([three, two, one], '2027-01-05', LONG_ON)).toEqual({
      from: two,
      to: three,
    });
  });

  test('on its last day a cycle has not ended', () => {
    expect(rolloverStep([one, two], '2026-12-20', LONG_ON)).toBeNull();
  });

  test('nothing when no cycle follows it yet', () => {
    expect(rolloverStep([one], '2026-12-26', LONG_ON)).toBeNull();
  });

  test('a cycle that ended before automatic cycles were turned on keeps its issues', () => {
    // Turned on the day after One ended: One is left as it was.
    expect(rolloverStep([one, two], '2026-12-22', new Date('2026-12-21T09:00:00Z'))).toBeNull();
    // Never while they are off.
    expect(rolloverStep([one, two], '2026-12-22', null)).toBeNull();
  });

  test('one ending on the day they were turned on moves on', () => {
    expect(rolloverStep([one, two], '2026-12-21', new Date('2026-12-20T18:00:00Z'))).toEqual({
      from: one,
      to: two,
    });
  });

  test('that day is read on the cycle’s own calendar', () => {
    // 01:00 on the 21st in UTC is still the 20th in New York, One's last day.
    const turnedOn = new Date('2026-12-21T01:00:00Z');
    const there = { ...one, timeZone: 'America/New_York' };
    expect(endedSinceOn(there, turnedOn)).toBe(true);
    expect(endedSinceOn(one, turnedOn)).toBe(false);
  });
});

describe('the settings a board takes', () => {
  test('within their ranges, and off with null', () => {
    const ok = updateProjectSchema.safeParse({
      cycleWeeks: 2,
      cycleCooldownDays: 0,
      cycleStartsOn: '2026-12-28',
      cyclesAhead: 2,
      cycleAutoRollover: true,
      cycleTimeZone: 'Europe/London',
    });
    expect(ok.success).toBe(true);
    expect(updateProjectSchema.safeParse({ cycleWeeks: null }).success).toBe(true);
  });

  test('refused outside them', () => {
    for (const bad of [
      { cycleWeeks: 0 },
      { cycleWeeks: 9 },
      { cycleCooldownDays: -1 },
      { cycleCooldownDays: 15 },
      { cyclesAhead: 0 },
      { cyclesAhead: 7 },
      { cycleStartsOn: '28/12/2026' },
      { cycleTimeZone: '+05:30' },
      { cycleWeeks: 1.5 },
    ]) {
      expect(updateProjectSchema.safeParse(bad).success).toBe(false);
    }
  });
});

describe('live', () => {
  const changed: ServerEvent = {
    type: 'cycle.changed',
    workspaceId: 'w1',
    projectId: 'p1',
    actorId: null,
  };

  test('cycles made by Robis refresh that board’s cycles and cards, and pull that board alone', () => {
    expect(staleKeys(changed)).toEqual([
      ['cycles', 'w1', 'p1'],
      ['issues', 'w1', 'p1'],
    ]);
    expect(concernsBoard(changed, 'p1')).toBe(true);
    expect(concernsBoard(changed, 'p2')).toBe(false);
    expect(concernsIssue(changed, 'i1')).toBe(false);
  });
});
