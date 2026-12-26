import { describe, expect, test } from 'bun:test';
import { personTitle } from '@robis/web/lib/person-title.ts';
import {
  awayDaysThisWeek,
  awayLine,
  awayNotice,
  awayOn,
  awayOnDueLine,
  backAfterDue,
  backMorning,
  backOn,
  cardAwayLine,
  dueWhileAway,
  movedLine,
  movesToBack,
  pickerName,
  shortDay,
} from '@robis/web/lib/time-off.ts';

describe('the day an issue moves to when its assignee is away on it', () => {
  // Fri 8 and Mon 11 Jan are one break; back Tue 12.
  const ana = { timeOff: ['2027-01-08', '2027-01-11'] };

  test('the first working day back after the break that takes in the due day', () => {
    expect(backAfterDue(ana, '2027-01-08')).toBe('2027-01-12');
    expect(backAfterDue(ana, '2027-01-11')).toBe('2027-01-12');
  });

  test('none when not away that day, unassigned or undated', () => {
    expect(backAfterDue(ana, '2027-01-07')).toBeNull();
    expect(backAfterDue(null, '2027-01-08')).toBeNull();
    expect(backAfterDue(ana, null)).toBeNull();
    expect(backAfterDue({}, '2027-01-08')).toBeNull();
  });
});

describe('the Away mark on a board card', () => {
  const timeOff = new Map([['ana', ['2027-01-05']]]);
  const card = { assigneeId: 'ana', assigneeName: 'Ana', dueOn: '2027-01-05' };

  test('says the assignee is away on the due day while the issue is open', () => {
    expect(cardAwayLine(card, timeOff, false)).toBe('Ana is away on the day it is due.');
  });

  test('quiet once finished, on another day, unassigned, or with no days away known', () => {
    expect(cardAwayLine(card, timeOff, true)).toBeNull();
    expect(cardAwayLine({ ...card, dueOn: '2027-01-06' }, timeOff, false)).toBeNull();
    expect(cardAwayLine({ ...card, dueOn: null }, timeOff, false)).toBeNull();
    expect(cardAwayLine({ ...card, assigneeId: null }, timeOff, false)).toBeNull();
    expect(cardAwayLine(card, undefined, false)).toBeNull();
    expect(cardAwayLine(card, new Map(), false)).toBeNull();
  });
});

describe('moving what falls due while you are away to when you are back', () => {
  // Tue 5 Jan alone; Fri 8 and Mon 11 Jan are one break across the weekend.
  const timeOff = ['2027-01-05', '2027-01-08', '2027-01-11'];
  const issue = (key: string, dueOn: string | null) => ({
    id: `id-${key}`,
    workspaceId: 'ws',
    key,
    dueOn,
  });

  test('each goes to the first working day after its own break', () => {
    const moves = movesToBack(
      [
        issue('WR-1', '2027-01-08'),
        issue('WR-2', '2027-01-06'),
        issue('WR-3', '2027-01-05'),
        issue('WR-4', null),
        issue('WR-5', '2027-01-11'),
      ],
      timeOff,
      '2027-01-05',
    );
    expect(moves.map(({ key, from, to }) => [key, from, to])).toEqual([
      ['WR-1', '2027-01-08', '2027-01-12'],
      ['WR-3', '2027-01-05', '2027-01-06'],
      ['WR-5', '2027-01-11', '2027-01-12'],
    ]);
    expect(moves[0]).toMatchObject({ id: 'id-WR-1', workspaceId: 'ws' });
  });

  test('days already past and no days away move nothing', () => {
    expect(movesToBack([issue('WR-3', '2027-01-05')], timeOff, '2027-01-06')).toEqual([]);
    expect(movesToBack([issue('WR-3', '2027-01-05')], undefined, '2027-01-04')).toEqual([]);
    expect(movesToBack([issue('WR-3', '2027-01-05')], [], '2027-01-04')).toEqual([]);
  });

  test('says one key, a count to one day, or a count to each break', () => {
    const at = (key: string, to: string) => ({ id: key, workspaceId: 'ws', key, from: to, to });
    expect(movedLine([at('WR-1', '2027-01-12')])).toBe(`Moved WR-1 to ${shortDay('2027-01-12')}.`);
    expect(movedLine([at('WR-1', '2027-01-12'), at('WR-5', '2027-01-12')])).toBe(
      `Moved 2 issues to ${shortDay('2027-01-12')}.`,
    );
    expect(movedLine([at('WR-1', '2027-01-12'), at('WR-3', '2027-01-06')])).toBe(
      'Moved 2 issues to the first day back from each break.',
    );
  });

  test('says the move in Spanish, with the day in Spanish', () => {
    const at = (key: string, to: string) => ({ id: key, workspaceId: 'ws', key, from: to, to });
    const day = shortDay('2027-01-12', 'es');
    expect(day).not.toBe(shortDay('2027-01-12'));
    expect(movedLine([at('WR-1', '2027-01-12')], 'es')).toBe(`Movida WR-1 al ${day}.`);
    expect(movedLine([at('WR-1', '2027-01-12'), at('WR-5', '2027-01-12')], 'es')).toBe(
      `Movidas 2 tareas al ${day}.`,
    );
    expect(movedLine([at('WR-1', '2027-01-12'), at('WR-3', '2027-01-06')], 'es')).toBe(
      'Movidas 2 tareas al primer día de vuelta de cada ausencia.',
    );
  });
});

describe('your issues due while you are away', () => {
  const timeOff = ['2027-01-05', '2027-01-08', '2027-01-11'];
  const issue = (key: string, dueOn: string | null) => ({ key, dueOn });

  test('names those due on a day away from today on, then counts the rest', () => {
    const issues = [
      issue('WR-1', '2027-01-08'),
      issue('WR-2', '2027-01-06'),
      issue('WR-3', '2027-01-05'),
      issue('WR-4', null),
      issue('WR-5', '2027-01-11'),
    ];
    expect(dueWhileAway(issues, timeOff, '2027-01-06')).toBe(
      'Due while you are away: WR-1 (Fri 8 Jan), WR-5 (Mon 11 Jan).',
    );
    expect(
      dueWhileAway(
        [...issues, issue('WR-6', '2027-01-08'), issue('WR-7', '2027-01-11')],
        timeOff,
        '2027-01-06',
      ),
    ).toBe(
      'Due while you are away: WR-1 (Fri 8 Jan), WR-5 (Mon 11 Jan), WR-6 (Fri 8 Jan) and 1 more.',
    );
  });

  test('says nothing with no days away or none due on them', () => {
    expect(dueWhileAway([issue('WR-1', '2027-01-08')], [], '2027-01-06')).toBeNull();
    expect(dueWhileAway([issue('WR-1', '2027-01-07')], timeOff, '2027-01-06')).toBeNull();
  });
});

describe('pausing pushes until you are back', () => {
  // Friday 8 January 2027, at noon on the local clock.
  const now = new Date(2027, 0, 8, 12);

  test('runs to nine in the morning of the first working day back', () => {
    const back = backMorning(['2027-01-08'], '2027-01-08', now, 7);
    expect(back?.day).toBe('2027-01-11');
    expect(back?.at.getTime()).toBe(new Date(2027, 0, 11, 9).getTime());
    expect(shortDay('2027-01-11')).toBe('Mon 11 Jan');
  });

  test('is not offered when you are not away today, or are back too far off', () => {
    expect(backMorning(['2027-01-11'], '2027-01-08', now, 7)).toBeNull();
    expect(backMorning(undefined, '2027-01-08', now, 7)).toBeNull();
    const fortnight = [
      '2027-01-08',
      '2027-01-11',
      '2027-01-12',
      '2027-01-13',
      '2027-01-14',
      '2027-01-15',
    ];
    expect(backMorning(fortnight, '2027-01-08', now, 7)).toBeNull();
  });
});

/** 2027-01-08 is a Friday. */

describe('time away beside a name', () => {
  test('back on the next working day, a weekend inside a break counted as part of it', () => {
    expect(backOn(new Set(['2027-01-06']), '2027-01-06')).toBe('2027-01-07');
    expect(backOn(new Set(['2027-01-08']), '2027-01-08')).toBe('2027-01-11');
    expect(backOn(new Set(['2027-01-08', '2027-01-11']), '2027-01-08')).toBe('2027-01-12');
    expect(backOn(new Set(['2027-01-07', '2027-01-08']), '2027-01-07')).toBe('2027-01-11');
  });

  test('says away today and when back, away tomorrow, or nothing', () => {
    expect(awayLine(['2027-01-08', '2027-01-11'], '2027-01-08')).toBe(
      'Away today, back Tue 12 Jan',
    );
    expect(awayLine(['2027-01-08'], '2027-01-07')).toBe('Away tomorrow');
    expect(awayLine(['2027-01-20'], '2027-01-07')).toBeNull();
    expect(awayLine([], '2027-01-07')).toBeNull();
    expect(awayLine(undefined, '2027-01-07')).toBeNull();
  });

  test('a name hover carries the line, on the viewer’s own day', () => {
    const now = new Date(2027, 0, 8, 10);
    expect(personTitle('Ana', { timeOff: ['2027-01-08'] }, now)).toBe(
      'Ana\nAway today, back Mon 11 Jan',
    );
    expect(personTitle('Ana', { timeOff: [] }, now)).toBeUndefined();
  });

  test('who is away on a day, in the order given', () => {
    const people = [
      { name: 'Ana', timeOff: ['2027-01-08'] },
      { name: 'Ben', timeOff: [] },
      { name: 'Cleo', timeOff: ['2027-01-07', '2027-01-08'] },
    ];
    expect(awayOn(people, '2027-01-08').map((p) => p.name)).toEqual(['Ana', 'Cleo']);
    expect(awayOn(people, '2027-01-09')).toEqual([]);
  });
});

describe('an assignee away on the due day', () => {
  const ana = { name: 'Ana', timeOff: ['2027-01-08', '2027-01-11'] };

  test('is said when the due day is one of their days away', () => {
    expect(awayOnDueLine(ana, '2027-01-08')).toBe('Ana is away on the day it is due.');
  });

  test('says nothing for another day, no due day, nobody assigned or no days away', () => {
    expect(awayOnDueLine(ana, '2027-01-07')).toBeNull();
    expect(awayOnDueLine(ana, null)).toBeNull();
    expect(awayOnDueLine(null, '2027-01-08')).toBeNull();
    expect(awayOnDueLine({ name: 'Ben' }, '2027-01-08')).toBeNull();
  });
});

describe('a name in the assignee picker', () => {
  test('says when the person is away today or tomorrow, and is just the name otherwise', () => {
    const ana = { name: 'Ana', timeOff: ['2027-01-08'] };
    expect(pickerName(ana, '2027-01-08')).toBe('Ana (away today, back Mon 11 Jan)');
    expect(pickerName(ana, '2027-01-07')).toBe('Ana (away tomorrow)');
    expect(pickerName(ana, '2027-01-04')).toBe('Ana');
    expect(pickerName({ name: 'Ben' }, '2027-01-08')).toBe('Ben');
  });
});

describe('who in a conversation is away', () => {
  const today = '2027-01-08';

  test('names one person away, with the day they are back', () => {
    const people = [{ name: 'Ana', timeOff: ['2027-01-08'] }, { name: 'Ben' }];
    expect(awayNotice(people, today)).toBe('Ana is away today, back Mon 11 Jan.');
  });

  test('lists each when more than one is away', () => {
    const people = [
      { name: 'Ana', timeOff: ['2027-01-08'] },
      { name: 'Ben', timeOff: ['2027-01-11'] },
    ];
    expect(awayNotice(people, '2027-01-10')).toBe('Ben is away tomorrow.');
    expect(awayNotice([...people, { name: 'Cy', timeOff: ['2027-01-09'] }], today)).toBe(
      'Away: Ana, away today, back Mon 11 Jan; Cy, away tomorrow.',
    );
  });

  test('says nothing when nobody is away', () => {
    expect(awayNotice([{ name: 'Ben' }], today)).toBeNull();
    expect(awayNotice([], today)).toBeNull();
  });
});

describe('days away this week, beside a load', () => {
  test('counts working days away in the seven from today, weekends left out', () => {
    // Wednesday 6 January 2027: the week runs to Tuesday 12th.
    const timeOff = ['2027-01-06', '2027-01-08', '2027-01-09', '2027-01-12', '2027-01-13'];
    expect(awayDaysThisWeek(timeOff, '2027-01-06')).toBe(3);
    expect(awayDaysThisWeek([], '2027-01-06')).toBe(0);
    expect(awayDaysThisWeek(undefined, '2027-01-06')).toBe(0);
  });
});

describe('away, in Spanish', () => {
  test('says away today and when back, or away tomorrow, in the chosen language', () => {
    expect(awayLine(['2027-01-08', '2027-01-11'], '2027-01-08', 'es')).toMatch(
      /^Fuera hoy, vuelve el mar/,
    );
    expect(awayLine(['2027-01-08'], '2027-01-07', 'es')).toBe('Fuera mañana');
  });
});
