import { describe, expect, test } from 'bun:test';
import {
  AGENT_WITHHELD,
  agentCan,
  can,
  isOrgDateRule,
  nextOrgDate,
  ORG_DATE_LEAD_DAYS_MAX,
  type OrgDateRule,
  orgDateIn,
  orgDateLanding,
  ROLES,
} from '@robis/shared';

/**
 * The organization calendar's sums (O7), without a database: where a
 * yearly date falls in a given year, the next time it comes, and whether
 * it is on someone's day yet, lead time included. Leap years, 29 February,
 * first and last weekday rules and the turn of the year are each held here.
 */

const fixed = (month: number, day: number): OrgDateRule => ({ kind: 'fixed', month, day });
const weekday = (month: number, weekday: number, nth: number): OrgDateRule => ({
  kind: 'weekday',
  month,
  weekday,
  nth,
});
const workday = (month: number, nth: number): OrgDateRule => ({ kind: 'workday', month, nth });

describe('a fixed date', () => {
  test('falls on its month and day each year', () => {
    expect(orgDateIn(fixed(3, 15), 2027)).toBe('2027-03-15');
    expect(orgDateIn(fixed(12, 31), 2026)).toBe('2026-12-31');
    expect(orgDateIn(fixed(1, 1), 2028)).toBe('2028-01-01');
  });

  test('29 February is kept in a leap year and falls on 28 February in any other', () => {
    expect(orgDateIn(fixed(2, 29), 2028)).toBe('2028-02-29');
    expect(orgDateIn(fixed(2, 29), 2027)).toBe('2027-02-28');
    // 2100 is not a leap year; 2000 was.
    expect(orgDateIn(fixed(2, 29), 2100)).toBe('2100-02-28');
    expect(orgDateIn(fixed(2, 29), 2000)).toBe('2000-02-29');
  });
});

describe('a weekday rule', () => {
  test('the first Monday of September', () => {
    expect(orgDateIn(weekday(9, 1, 1), 2026)).toBe('2026-09-07');
    expect(orgDateIn(weekday(9, 1, 1), 2027)).toBe('2027-09-06');
    // 1 September 2025 was itself a Monday.
    expect(orgDateIn(weekday(9, 1, 1), 2025)).toBe('2025-09-01');
  });

  test('the second and fourth of a weekday', () => {
    // The second Tuesday of February 2027; the fourth Thursday of November 2026.
    expect(orgDateIn(weekday(2, 2, 2), 2027)).toBe('2027-02-09');
    expect(orgDateIn(weekday(11, 4, 4), 2026)).toBe('2026-11-26');
  });

  test('the last Friday of a month, and of a February in a leap year', () => {
    expect(orgDateIn(weekday(3, 5, -1), 2027)).toBe('2027-03-26');
    // 29 February 2028 is a Tuesday: the last Tuesday is the 29th.
    expect(orgDateIn(weekday(2, 2, -1), 2028)).toBe('2028-02-29');
    expect(orgDateIn(weekday(2, 2, -1), 2027)).toBe('2027-02-23');
  });

  test('Sunday is 0, as on the rest of Robis’s calendar', () => {
    expect(orgDateIn(weekday(5, 0, 1), 2027)).toBe('2027-05-02');
  });
});

describe('a working day rule', () => {
  test('the last weekday of March skips a weekend at the end of the month', () => {
    // 31 March 2024 was a Sunday, so the last weekday was Friday the 29th.
    expect(orgDateIn(workday(3, -1), 2024)).toBe('2024-03-29');
    expect(orgDateIn(workday(3, -1), 2027)).toBe('2027-03-31');
  });

  test('the first weekday of a month skips a weekend at its start', () => {
    // 1 August 2026 is a Saturday.
    expect(orgDateIn(workday(8, 1), 2026)).toBe('2026-08-03');
    expect(orgDateIn(workday(9, 1), 2026)).toBe('2026-09-01');
  });
});

describe('the next time a date comes', () => {
  test('is today when it falls today, later this year, or next year once passed', () => {
    expect(nextOrgDate(fixed(3, 15), '2027-03-15')).toBe('2027-03-15');
    expect(nextOrgDate(fixed(3, 15), '2027-01-02')).toBe('2027-03-15');
    expect(nextOrgDate(fixed(3, 15), '2027-03-16')).toBe('2028-03-15');
  });

  test('crosses the turn of the year', () => {
    expect(nextOrgDate(fixed(1, 2), '2026-12-29')).toBe('2027-01-02');
    expect(nextOrgDate(workday(1, 1), '2026-12-31')).toBe('2027-01-01');
  });

  test('29 February comes on the 28th after a leap year and on the 29th in one', () => {
    expect(nextOrgDate(fixed(2, 29), '2027-01-10')).toBe('2027-02-28');
    expect(nextOrgDate(fixed(2, 29), '2027-03-01')).toBe('2028-02-29');
  });
});

describe('whether a date is on someone’s day', () => {
  const budget = { rule: fixed(3, 15), leadDays: 7 };

  test('on the day itself, as nought days away', () => {
    expect(orgDateLanding(budget, '2027-03-15')).toEqual({ on: '2027-03-15', daysAway: 0 });
  });

  test('from the lead time before it, counting down', () => {
    expect(orgDateLanding(budget, '2027-03-08')).toEqual({ on: '2027-03-15', daysAway: 7 });
    expect(orgDateLanding(budget, '2027-03-14')).toEqual({ on: '2027-03-15', daysAway: 1 });
    expect(orgDateLanding(budget, '2027-03-07')).toBeNull();
  });

  test('not the day after, and with no lead only on the day', () => {
    expect(orgDateLanding(budget, '2027-03-16')).toBeNull();
    const plain = { rule: fixed(3, 15), leadDays: 0 };
    expect(orgDateLanding(plain, '2027-03-14')).toBeNull();
    expect(orgDateLanding(plain, '2027-03-15')).toEqual({ on: '2027-03-15', daysAway: 0 });
  });

  test('a heads up runs over the turn of the year', () => {
    const fair = { rule: workday(1, 1), leadDays: 5 };
    expect(orgDateLanding(fair, '2026-12-29')).toEqual({ on: '2027-01-01', daysAway: 3 });
  });

  test('the longest lead time reaches the date from that far', () => {
    const far = { rule: fixed(9, 1), leadDays: ORG_DATE_LEAD_DAYS_MAX };
    expect(orgDateLanding(far, '2027-07-03')).toEqual({
      on: '2027-09-01',
      daysAway: ORG_DATE_LEAD_DAYS_MAX,
    });
    expect(orgDateLanding(far, '2027-07-02')).toBeNull();
  });
});

describe('a rule is whole', () => {
  test('a fixed date names a day its month can have, 29 February included', () => {
    expect(isOrgDateRule(fixed(2, 29))).toBe(true);
    expect(isOrgDateRule(fixed(2, 30))).toBe(false);
    expect(isOrgDateRule(fixed(4, 31))).toBe(false);
    expect(isOrgDateRule(fixed(13, 1))).toBe(false);
    expect(isOrgDateRule(fixed(1, 0))).toBe(false);
  });

  test('a weekday rule names a weekday and first to fourth or last', () => {
    expect(isOrgDateRule(weekday(9, 1, 1))).toBe(true);
    expect(isOrgDateRule(weekday(9, 1, -1))).toBe(true);
    expect(isOrgDateRule(weekday(9, 7, 1))).toBe(false);
    expect(isOrgDateRule(weekday(9, 1, 5))).toBe(false);
    expect(isOrgDateRule(weekday(9, 1, 0))).toBe(false);
  });

  test('a working day rule is the first or the last', () => {
    expect(isOrgDateRule(workday(3, 1))).toBe(true);
    expect(isOrgDateRule(workday(3, -1))).toBe(true);
    expect(isOrgDateRule(workday(3, 2))).toBe(false);
  });
});

describe('who may do what', () => {
  test('admins and owners manage dates; members and guests do not', () => {
    expect(can('OWNER', 'org_date:manage')).toBe(true);
    expect(can('ADMIN', 'org_date:manage')).toBe(true);
    expect(can('MEMBER', 'org_date:manage')).toBe(false);
    expect(can('GUEST', 'org_date:manage')).toBe(false);
  });

  test('everyone who reads the calendar reads the dates, and an agent never manages them', () => {
    for (const role of ROLES) expect(can(role, 'meeting:read')).toBe(true);
    expect(AGENT_WITHHELD).toContain('org_date:manage');
    expect(agentCan('MEMBER', 'org_date:manage')).toBe(false);
  });
});
