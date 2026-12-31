import { describe, expect, test } from 'bun:test';
import { INTEREST_CONFIRM_EVERY_DAYS, interestConfirmationDue, type Role } from '@robis/shared';
import { dueLine, monthsSince } from '@robis/web/features/interests/interest-model.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';

/**
 * Who is due to confirm their register of interests, without a database:
 * organization mode on, a person who is a member and up today, and never
 * confirmed, confirmed a year or more ago, or an entry changed since; and
 * the line Your day says it in.
 */

const DAY = 86_400_000;
const now = new Date('2026-12-31T12:00:00.000Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * DAY);

const member = {
  organizationMode: true,
  role: 'MEMBER' as Role,
  userKind: 'human' as const,
  memberToday: true,
  confirmedAt: daysAgo(10),
  lastChangedAt: null,
  now,
};

describe('due to confirm', () => {
  test('a member, admin or owner who never confirmed is due', () => {
    for (const role of ['OWNER', 'ADMIN', 'MEMBER'] as const) {
      expect(interestConfirmationDue({ ...member, role, confirmedAt: null })).toBe('never');
    }
  });

  test(`a confirmation ${INTEREST_CONFIRM_EVERY_DAYS} days or more old is due, a day younger is not`, () => {
    expect(INTEREST_CONFIRM_EVERY_DAYS).toBe(365);
    const at = (days: number) => interestConfirmationDue({ ...member, confirmedAt: daysAgo(days) });
    expect(at(364)).toBeNull();
    expect(at(INTEREST_CONFIRM_EVERY_DAYS)).toBe('old');
    expect(at(800)).toBe('old');
  });

  test('an entry changed after the confirmation makes it due; one at or before does not', () => {
    const confirmedAt = daysAgo(10);
    const changedAt = (lastChangedAt: Date) =>
      interestConfirmationDue({ ...member, confirmedAt, lastChangedAt });
    expect(changedAt(new Date(confirmedAt.getTime() + 1))).toBe('changed');
    expect(changedAt(confirmedAt)).toBeNull();
    expect(changedAt(daysAgo(20))).toBeNull();
    // A year old and changed since reads as a year old.
    expect(
      interestConfirmationDue({ ...member, confirmedAt: daysAgo(400), lastChangedAt: daysAgo(1) }),
    ).toBe('old');
  });

  test('nobody is due where organization mode is off, nor a guest, an agent or someone not a member today', () => {
    const never = { ...member, confirmedAt: null };
    expect(interestConfirmationDue({ ...never, organizationMode: false })).toBeNull();
    expect(interestConfirmationDue({ ...never, role: 'GUEST' })).toBeNull();
    expect(interestConfirmationDue({ ...never, userKind: 'agent' })).toBeNull();
    expect(interestConfirmationDue({ ...never, memberToday: false })).toBeNull();
  });
});

describe('Your day’s line', () => {
  test('counts whole months since, never fewer than twelve', () => {
    expect(monthsSince('2025-10-15T09:00:00.000Z', now)).toBe(14);
    expect(monthsSince('2025-10-31T13:00:00.000Z', now)).toBe(14);
    expect(monthsSince('2024-12-31T12:00:00.000Z', now)).toBe(24);
    expect(monthsSince('2025-12-31T23:00:00.000Z', now)).toBe(12);
    // 365 days back in a leap year is a calendar day short of a year.
    expect(monthsSince('2024-01-01T00:00:00.000Z', new Date('2024-12-31T00:00:00.000Z'))).toBe(12);
  });

  test('says why in each language', () => {
    const old = { reason: 'old' as const, confirmedAt: '2025-10-15T09:00:00.000Z' };
    expect(dueLine(old, now)).toBe(
      'Confirm your register of interests: last confirmed 14 months ago',
    );
    expect(dueLine({ reason: 'never', confirmedAt: null }, now)).toBe(
      'Confirm your register of interests: never confirmed',
    );
    expect(dueLine({ reason: 'changed', confirmedAt: '2026-12-01T00:00:00.000Z' }, now)).toBe(
      'Confirm your register of interests: an entry changed since you confirmed',
    );
    expect(dueLine(old, now, 'es')).toBe(
      'Confirma tu registro de intereses: confirmado por última vez hace 14 meses',
    );
  });

  test('the count on the register reads in each language', () => {
    for (const words of [en, es]) {
      expect(words['interests.dueCount.one']).toContain('{count}');
      expect(words['interests.dueCount.other']).toContain('{count}');
    }
    expect(en['interests.dueCount.other']).toStartWith(
      '{count} people have not confirmed in the last year',
    );
  });
});
