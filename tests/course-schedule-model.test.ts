import { describe, expect, test } from 'bun:test';
import {
  rhythmLine,
  type TeamSchedule,
  teamStanding,
} from '@robis/web/features/courses/schedule-model.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';

/** The pure pieces of a course's schedule on screen, and its lines in the activity. */

const sayDay = (day: string) => day;
const sayWeekday = (weekday: number) => ['Sunday', 'Monday', 'Tuesday'][weekday] ?? '?';

describe('the check in rhythm in words', () => {
  test('an exact rhythm says it, counted in weeks', () => {
    expect(
      rhythmLine(
        { since: '2027-02-01', weekday: 1, everyWeeks: 2, exact: true },
        'en',
        sayDay,
        sayWeekday,
      ),
    ).toBe('Check in rounds open every 2 weeks on Monday, from 2027-02-01.');
    expect(
      rhythmLine(
        { since: '2027-02-02', weekday: 2, everyWeeks: 1, exact: true },
        'en',
        sayDay,
        sayWeekday,
      ),
    ).toBe('Check in rounds open every week on Tuesday, from 2027-02-02.');
  });

  test('the nearest rhythm says plainly that it is not every date given', () => {
    const line = rhythmLine(
      { since: '2027-02-01', weekday: 1, everyWeeks: 3, exact: false },
      'en',
      sayDay,
      sayWeekday,
    );
    expect(line).toStartWith('Check in rounds open every 3 weeks on Monday, from 2027-02-01. ');
    expect(line).toContain('not evenly spaced');
  });
});

describe('where a team stands with its course’s schedule', () => {
  const base: TeamSchedule = {
    schedule: {
      version: 2,
      publishedAt: '2026-12-28T10:00:00.000Z',
      items: [],
      checkins: null,
      course: { name: 'Studio', term: 'Spring' },
    },
    added: null,
    mayAdd: true,
    board: null,
  };

  test('none, new, a newer version, or added', () => {
    expect(teamStanding({ ...base, schedule: null })).toBe('none');
    expect(teamStanding(base)).toBe('new');
    expect(
      teamStanding({ ...base, added: { version: 1, addedAt: '2026-12-28T11:00:00.000Z' } }),
    ).toBe('update');
    expect(
      teamStanding({ ...base, added: { version: 2, addedAt: '2026-12-28T11:00:00.000Z' } }),
    ).toBe('added');
  });
});

describe('the schedule in the team’s activity', () => {
  test('published by the course, and added to a board by the team', () => {
    expect(
      describeEvent('course.schedule_published', { course: 'Studio', version: 1, items: 5 }),
    ).toBe('published a schedule for the course Studio');
    expect(
      describeEvent('course.schedule_added', { course: 'Studio', version: 1, board: 'Web' }),
    ).toBe('added the course’s schedule to the board Web');
    expect(describeEvent('course.schedule_added', { course: 'Studio' }, 'es')).toBe(
      'añadió el calendario del curso al tablero',
    );
  });
});
