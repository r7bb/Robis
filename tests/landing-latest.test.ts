import { describe, expect, test } from 'bun:test';
import { shippedOn } from '@robis/web/features/landing/shipped-on.ts';

/** The landing's newest few entries say when each shipped, in words. */
describe('when something shipped', () => {
  test('reads as a day, a month and a year', () => {
    expect(shippedOn('2026-12-24')).toBe('24 December 2026');
    expect(shippedOn('2026-01-05')).toBe('5 January 2026');
  });

  test('is the same day wherever the page is drawn', () => {
    const before = process.env.TZ;
    for (const zone of ['Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
      process.env.TZ = zone;
      expect(shippedOn('2026-12-24')).toBe('24 December 2026');
    }
    // Unset stays unset: assigning undefined would leave the zone "undefined"
    // for every later test in this process, behind formatters cached before.
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  });
});
