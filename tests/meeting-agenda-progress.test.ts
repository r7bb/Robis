import { describe, expect, test } from 'bun:test';
import { agendaProgress, agendaTimes, type ProgressItem, tookMinutes } from '@robis/shared';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { translatePlural } from '@robis/web/lib/i18n/translate.ts';

/**
 * Running a meeting's agenda, without a database: the running item's
 * clock, how far ahead or behind the plan the meeting is, what a finished
 * item took, and the words the page and the trail use for them.
 */

const START = '2030-01-14T10:00:00.000Z';
const MINUTE = 60_000;
const at = (minutes: number, seconds = 0) =>
  new Date(Date.parse(START) + minutes * MINUTE + seconds * 1000).toISOString();

/** Four items planned for 20, 10, none and 15 minutes: they start at 0, 20, 30 and 30. */
const PLANNED = [20, 10, null, 15] as const;

/** The items with their planned starts, and these runs ([started, ended] in minutes) laid over them. */
function items(runs: readonly (readonly [number, number | null] | null)[] = []): ProgressItem[] {
  const { starts } = agendaTimes(
    START,
    PLANNED.map((minutes) => ({ minutes })),
    60,
  );
  return PLANNED.map((minutes, index) => {
    const run = runs[index] ?? null;
    return {
      minutes,
      startsAt: starts[index]!,
      startedAt: run ? at(run[0]) : null,
      endedAt: run && run[1] !== null ? at(run[1]) : null,
    };
  });
}

describe('agendaProgress', () => {
  test('before any item starts it is waiting, with no running item and no pace', () => {
    expect(agendaProgress(items(), at(5))).toEqual({
      phase: 'waiting',
      running: null,
      behindMinutes: null,
    });
    expect(agendaProgress([], at(5)).phase).toBe('waiting');
  });

  test('an item running within its minutes counts whole minutes gone and left', () => {
    expect(agendaProgress(items([[0, null]]), at(12, 30))).toEqual({
      phase: 'running',
      running: { index: 0, elapsedMinutes: 12, minutesLeft: 8, over: false },
      behindMinutes: 0,
    });
  });

  test('an item at exactly its minutes is not over; a whole minute past is', () => {
    expect(agendaProgress(items([[0, null]]), at(20, 59)).running).toEqual({
      index: 0,
      elapsedMinutes: 20,
      minutesLeft: 0,
      over: false,
    });
    expect(agendaProgress(items([[0, null]]), at(24, 10)).running).toEqual({
      index: 0,
      elapsedMinutes: 24,
      minutesLeft: -4,
      over: true,
    });
  });

  test('an item without minutes counts only the minutes gone, and is never over', () => {
    const running = agendaProgress(
      items([
        [0, 20],
        [20, 30],
        [30, null],
      ]),
      at(41),
    ).running;
    expect(running).toEqual({ index: 2, elapsedMinutes: 11, minutesLeft: null, over: false });
  });

  test('a clock read before the item started counts no minutes gone', () => {
    expect(agendaProgress(items([[5, null]]), at(4))?.running?.elapsedMinutes).toBe(0);
  });

  test('a meeting started late runs behind by as much', () => {
    expect(agendaProgress(items([[6, null]]), at(7)).behindMinutes).toBe(6);
  });

  test('an item started before its planned time runs ahead', () => {
    const progress = agendaProgress(
      items([
        [0, 7],
        [7, null],
      ]),
      at(9),
    );
    expect(progress.running?.index).toBe(1);
    expect(progress.behindMinutes).toBe(-13);
  });

  test('an item started at its planned time is on time, rounded to the minute', () => {
    const progress = agendaProgress(
      [{ minutes: 10, startsAt: START, startedAt: at(0, 25), endedAt: null }],
      at(3),
    );
    expect(progress.behindMinutes).toBe(0);
  });

  test('all done: stopped, and the pace is the last item’s end against its planned end', () => {
    const done = items([
      [0, 22],
      [22, 33],
      [33, 34],
      [34, 50],
    ]);
    expect(agendaProgress(done, at(55))).toEqual({
      phase: 'stopped',
      running: null,
      behindMinutes: 5,
    });
  });

  test('finished early, part way through, the pace counts from the last item run', () => {
    const progress = agendaProgress(
      items([
        [0, 15],
        [15, 25],
      ]),
      at(40),
    );
    expect(progress).toEqual({ phase: 'stopped', running: null, behindMinutes: -5 });
  });

  test('a later week of a weekly meeting counts its plan from when its first item started', () => {
    const week = 7 * 24 * 60;
    const later = items([
      [week + 3, week + 25],
      [week + 25, null],
    ]);
    expect(agendaProgress(later, at(week + 26)).behindMinutes).toBe(2);
    expect(agendaProgress(items([[week + 3, null]]), at(week + 4)).behindMinutes).toBe(0);
  });
});

describe('tookMinutes', () => {
  test.each([
    [at(0), at(18), 18],
    [at(0), at(17, 40), 18],
    [at(0), at(0, 20), 0],
    [at(0), at(0), 0],
  ])('from %s to %s took %d minutes', (startedAt, endedAt, minutes) => {
    expect(tookMinutes(startedAt, endedAt)).toBe(minutes);
  });

  test('is null unless the item started and ended', () => {
    expect(tookMinutes(null, null)).toBeNull();
    expect(tookMinutes(at(0), null)).toBeNull();
  });
});

describe('the words for a running agenda', () => {
  test('count minutes in the singular and the plural, in English and Spanish', () => {
    expect(translatePlural('en', 'meetingAgenda.of', 20, { elapsed: 12 })).toBe('12 of 20 minutes');
    expect(translatePlural('en', 'meetingAgenda.over', 1)).toBe('1 minute over');
    expect(translatePlural('en', 'meetingAgenda.behind', 6)).toBe('Running 6 minutes behind');
    expect(translatePlural('en', 'meetingAgenda.ahead', 3)).toBe('Running 3 minutes ahead');
    expect(translatePlural('en', 'meetingAgenda.took', 18)).toBe('Took 18 minutes');
    expect(translatePlural('es', 'meetingAgenda.took', 1)).toBe('Duró 1 minuto');
    expect(translatePlural('es', 'meetingAgenda.over', 4)).toBe('4 minutos de más');
  });

  test.each([
    ['start', 'started the agenda of AGM'],
    ['next', 'moved to the next agenda item of AGM'],
    ['finish', 'finished the agenda of AGM'],
    ['reset', 'cleared the agenda times of AGM'],
  ])('the trail names a %s step and the meeting', (action, words) => {
    expect(describeEvent('meeting.agenda_step', { title: 'AGM', action })).toBe(words);
  });

  test('the trail reads in Spanish, and an unknown step as a move on', () => {
    expect(describeEvent('meeting.agenda_step', { title: 'AGM', action: 'start' }, 'es')).toBe(
      'empezó el orden del día de AGM',
    );
    expect(describeEvent('meeting.agenda_step', { action: 'toString' })).toBe(
      'moved to the next agenda item of',
    );
  });
});
