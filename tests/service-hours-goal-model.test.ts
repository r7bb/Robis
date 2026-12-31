import { describe, expect, test } from 'bun:test';
import { SERVICE_GOAL_MAX, SERVICE_GOAL_MIN } from '@robis/shared';
import {
  belowGoalMentions,
  filterByGoal,
  goalCounts,
  goalStanding,
  parseGoal,
  serviceHoursCsv,
} from '@robis/web/features/service-hours/service-hours-model.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { translatePlural } from '@robis/web/lib/i18n/translate.ts';

/**
 * The service hours goal without React: how approved hours stand against
 * it, the field that sets it, the keeper's counts and filter, the @names
 * below it, the CSV's column, the trail, and the words each reader sees.
 */

const lines = [
  { id: '1', name: 'Ana', username: 'ana', approvedHours: 24 },
  { id: '2', name: 'Ben', username: 'ben', approvedHours: 20 },
  { id: '3', name: 'Cy', username: 'cy', approvedHours: 19.75 },
  { id: '4', name: 'Dee', username: 'dee', approvedHours: 0 },
];

describe('where approved hours stand against the goal', () => {
  test('met at the goal exactly or above it, below it by even a quarter of an hour', () => {
    expect(goalStanding(20, 20)).toBe('met');
    expect(goalStanding(20.25, 20)).toBe('met');
    expect(goalStanding(19.75, 20)).toBe('below');
    expect(goalStanding(0, 1)).toBe('below');
    expect(goalStanding(0.75, 1)).toBe('below');
    expect(goalStanding(1, 1)).toBe('met');
    expect(goalStanding(500, 500)).toBe('met');
  });

  test('with no goal set there is no standing at all', () => {
    expect(goalStanding(0, null)).toBeNull();
    expect(goalStanding(40, null)).toBeNull();
  });
});

describe('the goal field', () => {
  test('takes a whole number of hours from 1 to 500 and nothing else', () => {
    expect(SERVICE_GOAL_MIN).toBe(1);
    expect(SERVICE_GOAL_MAX).toBe(500);
    expect(parseGoal('20')).toBe(20);
    expect(parseGoal(' 1 ')).toBe(1);
    expect(parseGoal('500')).toBe(500);
    for (const typed of ['', '0', '501', '12.5', '12,5', '-5', '+5', '1e2', 'twenty', '20h']) {
      expect({ typed, value: parseGoal(typed) }).toEqual({ typed, value: null });
    }
  });
});

describe('the keeper’s counts and filter', () => {
  test('counts everyone, those who met it and those below it', () => {
    expect(goalCounts(lines, 20)).toEqual({ all: 4, met: 2, below: 2 });
    expect(goalCounts(lines, 1)).toEqual({ all: 4, met: 3, below: 1 });
    expect(goalCounts(lines, null)).toEqual({ all: 4, met: 0, below: 0 });
    expect(goalCounts([], 20)).toEqual({ all: 0, met: 0, below: 0 });
  });

  test('the filter shows all, those who met it or those below it, in the order given, as a new list', () => {
    const all = filterByGoal(lines, 20, 'all');
    expect(all).toEqual(lines);
    expect(all).not.toBe(lines);
    expect(filterByGoal(lines, 20, 'met').map((line) => line.name)).toEqual(['Ana', 'Ben']);
    expect(filterByGoal(lines, 20, 'below').map((line) => line.name)).toEqual(['Cy', 'Dee']);
    expect(filterByGoal(lines, null, 'below')).toEqual([]);
  });

  test('the @names below it, in order, ready for a reminder', () => {
    expect(belowGoalMentions(lines, 20)).toBe('@cy @dee');
    expect(belowGoalMentions(lines, 1)).toBe('@dee');
    expect(belowGoalMentions(lines, null)).toBe('');
    expect(belowGoalMentions(lines.slice(0, 2), 20)).toBe('');
  });
});

describe('the CSV with a goal', () => {
  test('gains a Met the goal column, Yes or No, in the reader’s language', () => {
    expect(serviceHoursCsv(lines, 'en', 20)).toBe(
      'Name,Username,Approved hours,Met the goal\r\n' +
        'Ana,ana,24,Yes\r\nBen,ben,20,Yes\r\nCy,cy,19.75,No\r\nDee,dee,0,No\r\n',
    );
    const spanish = serviceHoursCsv(lines, 'es', 20).trimEnd().split('\r\n');
    expect(spanish.map((row) => row.split(',').at(-1))).toEqual([
      'Alcanzó la meta',
      'Sí',
      'Sí',
      'No',
      'No',
    ]);
  });

  test('has no such column when no goal is set', () => {
    expect(serviceHoursCsv(lines.slice(0, 1), 'en', null)).toBe(
      'Name,Username,Approved hours\r\nAna,ana,24\r\n',
    );
  });
});

describe('the goal in words', () => {
  test('the trail says what was set, or that it was cleared, in each language', () => {
    expect(describeEvent('workspace.service_hours_goal_set', { hours: 20 })).toBe(
      'set the service hours goal to 20 hours',
    );
    expect(describeEvent('workspace.service_hours_goal_set', { hours: 1 })).toBe(
      'set the service hours goal to 1 hour',
    );
    expect(describeEvent('workspace.service_hours_goal_set', { hours: null })).toBe(
      'cleared the service hours goal',
    );
    expect(describeEvent('workspace.service_hours_goal_set', { hours: 20 }, 'es')).toBe(
      'fijó la meta de horas de servicio en 20 horas',
    );
  });

  test('the keeper reads how many met it, and a member their own hours against it', () => {
    expect(translatePlural('en', 'serviceHours.goal.keeper', 20, { met: 12, all: 30 })).toBe(
      '12 of 30 met the 20 hour goal.',
    );
    expect(translatePlural('en', 'serviceHours.goal.member', 20, { hours: '12.5' })).toBe(
      'You have 12.5 of the organization’s 20 hours.',
    );
    expect(translatePlural('es', 'serviceHours.goal.member', 20, { hours: '12,5' })).toBe(
      'Llevas 12,5 de las 20 horas que pide la organización.',
    );
  });

  test('Copy @names below the goal says what it copies, in each language', () => {
    expect(en['serviceHours.goal.copyBelow']).toBe('Copy @names below the goal');
    expect(es['serviceHours.goal.copyBelow'].startsWith('Copiar @nombres')).toBe(true);
  });
});
