import { beforeAll, describe, expect, test } from 'bun:test';
import {
  carriesPastLimit,
  contracts,
  limitReachedOn,
  runOf,
  runsInARow,
  SEAT_LIMIT_YEARS_MAX,
  SEAT_LIMIT_YEARS_MIN,
  termLimit,
  yearsOn,
} from '@robis/shared';
import { limitLine } from '@robis/web/features/seats/seat-model.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { loadMessages } from '@robis/web/lib/i18n/translate.ts';

/**
 * Term limits on seats without a database: a person's back-to-back terms
 * as one run in a row, the day a run reaches a limit, where a term stands
 * against it, the words a seat shows, the trail's line, and the bounds the
 * contracts hold a limit to.
 */

beforeAll(() => loadMessages('es'));

const term = (startsOn: string, endsOn: string) => ({ startsOn, endsOn });

describe('a run in a row', () => {
  test('a term starting the day after another ends joins it', () => {
    expect(
      runsInARow([term('2023-07-01', '2026-06-30'), term('2020-07-01', '2023-06-30')]),
    ).toEqual([term('2020-07-01', '2026-06-30')]);
  });

  test('a gap of a single day breaks the run', () => {
    expect(
      runsInARow([term('2020-07-01', '2023-06-30'), term('2023-07-02', '2026-06-30')]),
    ).toEqual([term('2020-07-01', '2023-06-30'), term('2023-07-02', '2026-06-30')]);
  });

  test('overlapping terms count their shared days once, and one inside another adds nothing', () => {
    expect(
      runsInARow([
        term('2020-01-01', '2021-12-31'),
        term('2021-06-01', '2022-12-31'),
        term('2021-07-01', '2021-08-31'),
      ]),
    ).toEqual([term('2020-01-01', '2022-12-31')]);
  });

  test('a run ends at month and year ends as it does mid-month', () => {
    expect(
      runsInARow([term('2024-01-01', '2024-02-29'), term('2024-03-01', '2024-12-31')]),
    ).toEqual([term('2024-01-01', '2024-12-31')]);
  });

  test('the run holding a term, with or without the term among the others', () => {
    const terms = [
      term('2018-01-01', '2019-12-31'),
      term('2021-01-01', '2022-12-31'),
      term('2023-01-01', '2024-12-31'),
    ];
    expect(runOf(terms, term('2023-01-01', '2024-12-31'))).toEqual(
      term('2021-01-01', '2024-12-31'),
    );
    // A term still to come, starting the day after the last one, carries the run on.
    expect(runOf(terms, term('2025-01-01', '2026-12-31'))).toEqual(
      term('2021-01-01', '2026-12-31'),
    );
    // A term with nothing before it is a run of its own.
    expect(runOf([], term('2030-01-01', '2030-12-31'))).toEqual(term('2030-01-01', '2030-12-31'));
  });
});

describe('the day a run reaches its limit', () => {
  test('the run’s first day plus the limit in years', () => {
    expect(limitReachedOn('2022-06-30', 6)).toBe('2028-06-30');
    expect(yearsOn('2026-12-31', 1)).toBe('2027-12-31');
  });

  test('29 February falls to 28 February in a year without one, and stays in a leap year', () => {
    expect(yearsOn('2024-02-29', 1)).toBe('2025-02-28');
    expect(yearsOn('2024-02-29', 4)).toBe('2028-02-29');
    expect(limitReachedOn('2024-02-29', 3)).toBe('2027-02-28');
  });
});

describe('where a term stands against the limit', () => {
  const before = [term('2020-07-01', '2023-06-30')];

  test('a seat without a limit has nothing to say', () => {
    expect(termLimit(before, term('2023-07-01', '2026-06-30'), null)).toEqual({
      limitReachedOn: null,
      pastLimit: false,
    });
    expect(carriesPastLimit(before, term('2023-07-01', '2040-06-30'), null)).toBe(false);
  });

  test('a term still running counts from its run’s first day, and ends inside the limit', () => {
    expect(termLimit(before, term('2023-07-01', '2026-06-30'), 6)).toEqual({
      limitReachedOn: '2026-07-01',
      pastLimit: false,
    });
    expect(carriesPastLimit(before, term('2023-07-01', '2026-06-30'), 6)).toBe(false);
  });

  test('a term ending on the day the limit is reached runs past it', () => {
    expect(termLimit(before, term('2023-07-01', '2026-07-01'), 6)).toEqual({
      limitReachedOn: '2026-07-01',
      pastLimit: true,
    });
    expect(carriesPastLimit(before, term('2023-07-01', '2026-07-01'), 6)).toBe(true);
  });

  test('a term in the future, back to back with the last, carries the run past the limit', () => {
    const run = [term('2020-07-01', '2023-06-30'), term('2023-07-01', '2026-06-30')];
    expect(carriesPastLimit(run, term('2026-07-01', '2029-06-30'), 6)).toBe(true);
    expect(termLimit(run, term('2026-07-01', '2029-06-30'), 6).limitReachedOn).toBe('2026-07-01');
  });

  test('a term after a gap starts the count again', () => {
    const run = [term('2020-07-01', '2026-06-30')];
    expect(carriesPastLimit(run, term('2026-07-02', '2029-06-30'), 6)).toBe(false);
    expect(termLimit(run, term('2026-07-02', '2029-06-30'), 6)).toEqual({
      limitReachedOn: '2032-07-02',
      pastLimit: false,
    });
  });

  test('a term filling a gap joins the runs either side, and the whole run is counted', () => {
    const terms = [term('2020-01-01', '2021-12-31'), term('2023-01-01', '2024-12-31')];
    expect(carriesPastLimit(terms, term('2022-01-01', '2022-12-31'), 4)).toBe(true);
    // The term itself ends before the limit: only the later one runs past it.
    expect(termLimit(terms, term('2022-01-01', '2022-12-31'), 4).pastLimit).toBe(false);
  });

  test('a run that starts on a leap day reaches a one-year limit on 28 February', () => {
    expect(termLimit([], term('2024-02-29', '2025-02-27'), 1)).toEqual({
      limitReachedOn: '2025-02-28',
      pastLimit: false,
    });
    expect(carriesPastLimit([], term('2024-02-29', '2025-02-28'), 1)).toBe(true);
  });
});

describe('what a seat shows about its limit', () => {
  test('quietly, the day the limit is reached', () => {
    expect(limitLine({ limitReachedOn: '2028-06-30', pastLimit: false }, 6)).toEqual({
      tone: 'quiet',
      text: 'Reaches the 6 year limit on 30 June 2028',
    });
  });

  test('in a warning tone, a term that runs past it', () => {
    expect(limitLine({ limitReachedOn: '2028-06-30', pastLimit: true }, 9)).toEqual({
      tone: 'warning',
      text: 'This term runs past the 9 year limit',
    });
  });

  test('nothing without a limit, or for a term already over', () => {
    expect(limitLine({ limitReachedOn: null, pastLimit: false }, null)).toBeNull();
    expect(limitLine({ limitReachedOn: null, pastLimit: false }, 6)).toBeNull();
  });

  test('in Spanish, one year and many', () => {
    expect(limitLine({ limitReachedOn: '2028-06-30', pastLimit: false }, 6, 'es')?.text).toBe(
      'Llega al límite de 6 años el 30 de junio de 2028',
    );
    expect(limitLine({ limitReachedOn: '2028-06-30', pastLimit: true }, 1, 'es')?.text).toBe(
      'Este periodo pasa del límite de 1 año',
    );
  });
});

describe('the trail and the contracts', () => {
  test('a term recorded past the limit says so in the trail', () => {
    expect(
      describeEvent('seat.term_started', {
        name: 'Chair',
        startsOn: '2028-07-01',
        username: 'dana',
        pastLimit: true,
      }),
    ).toBe('gave the seat Chair to @dana from 2028-07-01, past its limit of years in a row');
  });

  test('a limit is a whole number of years from 1 to 20, or none', () => {
    const body = contracts['seats.update'].body;
    expect(SEAT_LIMIT_YEARS_MIN).toBe(1);
    expect(SEAT_LIMIT_YEARS_MAX).toBe(20);
    expect(body.safeParse({ limitYears: 1 }).success).toBe(true);
    expect(body.safeParse({ limitYears: 20 }).success).toBe(true);
    expect(body.safeParse({ limitYears: null }).success).toBe(true);
    expect(body.safeParse({ limitYears: 0 }).success).toBe(false);
    expect(body.safeParse({ limitYears: 21 }).success).toBe(false);
    expect(body.safeParse({ limitYears: 2.5 }).success).toBe(false);
  });
});
