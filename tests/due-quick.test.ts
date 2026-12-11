import { describe, expect, test } from 'bun:test';
import { quickDueDays } from '@robis/web/lib/due-date.ts';

/** One tap for the due days people pick most, from the viewer's own today. */
describe('quick due days', () => {
  test('on a Wednesday: today, tomorrow, this Friday, next Monday', () => {
    expect(quickDueDays('2026-11-18')).toEqual([
      { label: 'Today', day: '2026-11-18' },
      { label: 'Tomorrow', day: '2026-11-19' },
      { label: 'Friday', day: '2026-11-20' },
      { label: 'Monday', day: '2026-11-23' },
    ]);
  });

  test('on a Thursday, Friday is tomorrow: named once, as Tomorrow', () => {
    expect(quickDueDays('2026-11-19').map((d) => d.label)).toEqual(['Today', 'Tomorrow', 'Monday']);
  });

  test('on a Friday, Friday is today; on a Sunday, Monday is tomorrow', () => {
    expect(quickDueDays('2026-11-20')).toEqual([
      { label: 'Today', day: '2026-11-20' },
      { label: 'Tomorrow', day: '2026-11-21' },
      { label: 'Monday', day: '2026-11-23' },
    ]);
    expect(quickDueDays('2026-11-22')).toEqual([
      { label: 'Today', day: '2026-11-22' },
      { label: 'Tomorrow', day: '2026-11-23' },
      { label: 'Friday', day: '2026-11-27' },
    ]);
  });

  test('on a Monday, Monday means next week; across a month and a year', () => {
    expect(quickDueDays('2026-11-23').at(-1)).toEqual({ label: 'Monday', day: '2026-11-30' });
    expect(quickDueDays('2026-12-31')).toEqual([
      { label: 'Today', day: '2026-12-31' },
      { label: 'Tomorrow', day: '2027-01-01' },
      { label: 'Monday', day: '2027-01-04' },
    ]);
  });
});
