import { describe, expect, test } from 'bun:test';
import { hoursOfQuarters, quartersOfHours } from '@robis/shared';
import {
  approvedTotal,
  decisionWords,
  type EntryFacts,
  entryProblems,
  filterEntries,
  hoursWords,
  parseHours,
  serviceHoursCsv,
  serviceHoursCsvName,
} from '@robis/web/features/service-hours/service-hours-model.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { SEATS_TABS } from '@robis/web/lib/page-tabs.ts';
import { staleKeys } from '@robis/web/lib/realtime-events.ts';

/**
 * The service hours record without React: hours as typed into quarters,
 * hours in words, what is wrong with a new entry, where an entry stands in
 * words, the keeper's filter, the sum of approved hours, and the CSV a
 * keeper downloads.
 */

const TODAY = '2026-12-30';

describe('hours in quarters', () => {
  test('typed hours become whole quarters, a point or a comma before the fraction', () => {
    expect(parseHours('2')).toBe(8);
    expect(parseHours(' 1.5 ')).toBe(6);
    expect(parseHours('1,25')).toBe(5);
    expect(parseHours('.75')).toBe(3);
    expect(parseHours('0.25')).toBe(1);
    expect(parseHours('24')).toBe(96);
  });

  test('anything off the quarter steps, under a quarter, over 24 or not a number is refused', () => {
    for (const typed of ['', ' ', '0', '0.1', '1.3', '24.25', '25', '-1', '1h', '1:30', '1.2.3']) {
      expect({ typed, quarters: parseHours(typed) }).toEqual({ typed, quarters: null });
    }
  });

  test('the shared rule agrees both ways, so a sum of quarters is exact', () => {
    expect(quartersOfHours(2.5)).toBe(10);
    expect(quartersOfHours(0.2)).toBeNull();
    expect(quartersOfHours(0)).toBeNull();
    expect(quartersOfHours(24.25)).toBeNull();
    expect(quartersOfHours(Number.NaN)).toBeNull();
    expect(hoursOfQuarters(10)).toBe(2.5);
  });

  test('hours in words, in each language’s own numbers', () => {
    expect(hoursWords(1)).toBe('1 hour');
    expect(hoursWords(2.5)).toBe('2.5 hours');
    expect(hoursWords(0)).toBe('0 hours');
    expect(hoursWords(1.25, 'es')).toBe('1,25 horas');
    expect(hoursWords(1, 'es')).toBe('1 hora');
  });
});

describe('a new entry', () => {
  test('is ready with a day up to today, quarter hours and what was done', () => {
    expect(entryProblems({ servedOn: TODAY, hours: '1.5', what: 'Food bank' }, TODAY)).toEqual({});
  });

  test('says what is missing or wrong, field by field', () => {
    expect(entryProblems({ servedOn: '', hours: '1.3', what: '  ' }, TODAY)).toEqual({
      servedOn: 'serviceHours.form.dayMissing',
      hours: 'serviceHours.form.hoursBad',
      what: 'serviceHours.form.whatMissing',
    });
    expect(
      entryProblems({ servedOn: '2026-12-31', hours: '2', what: 'x'.repeat(201) }, TODAY),
    ).toEqual({
      servedOn: 'serviceHours.form.dayLater',
      what: 'serviceHours.form.whatLong',
    });
  });
});

const waiting: EntryFacts = {
  status: 'pending',
  decidedBy: null,
  decidedAt: null,
  declineReason: null,
  loggedByKeeper: false,
};

describe('where an entry stands, in words', () => {
  test('waiting, logged by a keeper, approved or declined with the reason', () => {
    expect(decisionWords(waiting, TODAY)).toBe('Waiting for an owner or admin');
    const decidedAt = '2026-10-03T12:00:00.000Z';
    expect(
      decisionWords(
        {
          ...waiting,
          status: 'approved',
          decidedBy: { name: 'Ada' },
          decidedAt,
          loggedByKeeper: true,
        },
        TODAY,
      ),
    ).toBe('Logged by a keeper');
    expect(
      decisionWords(
        { ...waiting, status: 'approved', decidedBy: { name: 'Ada' }, decidedAt },
        TODAY,
      ),
    ).toBe('Approved by Ada, 3 October');
    expect(
      decisionWords(
        {
          ...waiting,
          status: 'declined',
          decidedBy: { name: null },
          decidedAt,
          declineReason: 'Not a club event',
        },
        TODAY,
      ),
    ).toBe('Declined by Former member, 3 October: Not a club event');
    expect(
      decisionWords(
        { ...waiting, status: 'approved', decidedBy: { name: 'Ada' }, decidedAt },
        TODAY,
        'es',
      ),
    ).toBe('Aprobado por Ada, 3 de octubre');
  });
});

describe('the keeper’s lists', () => {
  const entries = [
    { id: 'a', status: 'approved' as const },
    { id: 'b', status: 'declined' as const },
    { id: 'c', status: 'approved' as const },
  ];

  test('the filter shows all, the approved or the declined, in the order given, as a new list', () => {
    const all = filterEntries(entries, 'all');
    expect(all.map((entry) => entry.id)).toEqual(['a', 'b', 'c']);
    expect(all).not.toBe(entries);
    expect(filterEntries(entries, 'approved').map((entry) => entry.id)).toEqual(['a', 'c']);
    expect(filterEntries(entries, 'declined').map((entry) => entry.id)).toEqual(['b']);
  });

  test('the approved hours add up exactly, in quarters', () => {
    const line = (approvedHours: number) => ({ id: 'x', name: 'X', username: 'x', approvedHours });
    expect(approvedTotal([line(0.25), line(0.5), line(1.75), line(0)])).toBe(2.5);
    expect(approvedTotal([])).toBe(0);
  });
});

describe('the CSV', () => {
  test('a row a person with plain numbers, headers in the reader’s language, formulas kept as text', () => {
    const lines = [
      { id: '1', name: 'Sam', username: 'sam', approvedHours: 4.5 },
      { id: '2', name: '=HYPERLINK("x")', username: 'eve', approvedHours: 0 },
    ];
    expect(serviceHoursCsv(lines, 'en')).toBe(
      'Name,Username,Approved hours\r\nSam,sam,4.5\r\n"\'=HYPERLINK(""x"")",eve,0\r\n',
    );
    expect(serviceHoursCsv([], 'es')).toBe('Nombre,Usuario,Horas aprobadas\r\n');
    expect(serviceHoursCsvName({ from: '2026-09-01', to: '2026-12-30' })).toBe(
      'service-hours-2026-09-01-to-2026-12-30.csv',
    );
  });
});

describe('the page', () => {
  test('Service hours is a tab after Attendance', () => {
    expect(SEATS_TABS.at(-1)).toEqual({ path: 'seats/service-hours', label: 'nav.serviceHours' });
  });

  test('every button’s name for a screen reader begins with the words on it, in each language', () => {
    for (const words of [en, es]) {
      const pairs = [
        ['serviceHours.csv.downloadFor', 'serviceHours.csv.download'],
        ['serviceHours.approveFor', 'serviceHours.approve'],
        ['serviceHours.declineFor', 'serviceHours.decline'],
        ['serviceHours.undoFor', 'serviceHours.undo'],
        ['serviceHours.withdrawFor', 'serviceHours.withdraw'],
        ['serviceHours.withdrawYesFor', 'serviceHours.withdrawYes'],
        ['serviceHours.withdrawKeepFor', 'serviceHours.withdrawKeep'],
      ] as const;
      for (const [named, visible] of pairs) {
        expect(words[named].startsWith(words[visible])).toBe(true);
      }
    }
  });

  test('a change reads the record again, every range of it', () => {
    expect(
      staleKeys({ type: 'service_hours.changed', workspaceId: 'ws-1', actorId: null }),
    ).toEqual([['service-hours', 'ws-1']]);
  });

  test('the trail says what was decided for whom, by day and hours only', () => {
    const payload = { servedOn: '2026-10-03', hours: 2.5, username: 'sam' };
    expect(describeEvent('service_hours.approved', payload)).toBe(
      'approved service hours for @sam: 2.5 on 2026-10-03',
    );
    expect(describeEvent('service_hours.declined', payload)).toBe(
      'declined service hours for @sam: 2.5 on 2026-10-03',
    );
    expect(describeEvent('service_hours.undone', { ...payload, from: 'declined' })).toBe(
      'undid the decision on service hours for @sam: 2.5 on 2026-10-03',
    );
    expect(describeEvent('service_hours.withdrawn', payload, 'es')).toBe(
      'retiró horas de servicio aprobadas de @sam: 2.5 del 2026-10-03',
    );
  });
});
