import { describe, expect, test } from 'bun:test';
import { cycleLine, doneShare } from '@robis/web/features/insights/cycles-now-model.ts';

/** Every board's running cycle on Insights: how far along, in a line. */

const cycle = { total: 10, done: 3, canceled: 2, added: 1, carried: 2, endsOn: '2026-12-05' };

describe('cycles running now', () => {
  test('done of what is planned, canceled work left out', () => {
    expect(doneShare(cycle)).toBe(3 / 8);
    expect(doneShare({ ...cycle, total: 2, canceled: 2, done: 0 })).toBe(0);
  });

  test('one line: done of planned, days left, added and carried', () => {
    expect(cycleLine(cycle, '2026-12-01')).toBe(
      '3 of 8 done · 4 days left · 1 added mid-cycle · 2 carried over',
    );
    expect(cycleLine({ ...cycle, added: 0, carried: 0 }, '2026-12-05')).toBe(
      '3 of 8 done · ends today',
    );
    expect(
      cycleLine(
        { ...cycle, added: 0, carried: 0, estimatedMinutes: 1200, estimatedDoneMinutes: 360 },
        '2026-12-05',
      ),
    ).toBe('3 of 8 done · 6h of 20h estimated done · ends today');
    expect(
      cycleLine(
        { ...cycle, added: 0, carried: 0, estimatedMinutes: 600, estimatedDoneMinutes: 0 },
        '2026-12-05',
      ),
    ).toBe('3 of 8 done · 0h of 10h estimated done · ends today');
  });
});
