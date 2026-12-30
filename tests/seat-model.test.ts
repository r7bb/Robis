import { describe, expect, test } from 'bun:test';
import {
  AGENT_WITHHELD,
  agentCan,
  binderText,
  binderTitle,
  can,
  dayBefore,
  ROLES,
  seatPath,
  seatsAvailable,
  seatToday,
  termCovers,
  termEndOn,
  termsOverlap,
} from '@robis/shared';
import {
  seatOwnerLabel,
  seatsToGive,
  sortSeats,
  termDay,
  termRange,
} from '@robis/web/features/seats/seat-model.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';

/**
 * Seats and terms (O1) and binders (O2) without a database: who may read
 * and manage seats, the calendar sums a term needs, the binder template's
 * words, how a seat that owns something is named, and the trail's lines.
 */

describe('who may read and manage seats', () => {
  test('every role reads seats; admins and owners manage them; members and guests do not', () => {
    for (const role of ROLES) expect(can(role, 'seat:read')).toBe(true);
    expect(can('OWNER', 'seat:manage')).toBe(true);
    expect(can('ADMIN', 'seat:manage')).toBe(true);
    expect(can('MEMBER', 'seat:manage')).toBe(false);
    expect(can('GUEST', 'seat:manage')).toBe(false);
  });

  test('an agent reads seats as its role allows, and is never an admin to manage them', () => {
    expect(agentCan('MEMBER', 'seat:read')).toBe(true);
    expect(agentCan('MEMBER', 'seat:manage')).toBe(false);
    expect(AGENT_WITHHELD).not.toContain('seat:read');
  });

  test('seats are offered where organization mode (O8) is on, and only there', () => {
    expect(seatsAvailable({ organizationMode: true })).toBe(true);
    expect(seatsAvailable({ organizationMode: false })).toBe(false);
  });
});

describe('terms on the calendar', () => {
  test('a term runs to the day before the same date its months on', () => {
    expect(termEndOn('2026-09-01', 12)).toBe('2027-08-31');
    expect(termEndOn('2027-01-15', 6)).toBe('2027-07-14');
    expect(termEndOn('2026-12-29', 1)).toBe('2027-01-28');
  });

  test('from a date a month does not have, it runs to the day before that month’s last', () => {
    expect(termEndOn('2027-01-31', 1)).toBe('2027-02-27');
    expect(termEndOn('2028-01-31', 1)).toBe('2028-02-28');
    expect(termEndOn('2026-08-31', 48)).toBe('2030-08-30');
  });

  test('the day before crosses months and years', () => {
    expect(dayBefore('2027-03-01')).toBe('2027-02-28');
    expect(dayBefore('2027-01-01')).toBe('2026-12-31');
  });

  test('today is the UTC calendar day', () => {
    expect(seatToday(new Date('2026-12-29T23:59:00Z'))).toBe('2026-12-29');
    expect(seatToday(new Date('2026-12-30T00:00:00Z'))).toBe('2026-12-30');
  });

  test('a term covers both its first and last day, and terms sharing a day overlap', () => {
    const term = { startsOn: '2026-09-01', endsOn: '2027-08-31' };
    expect(termCovers(term, '2026-09-01')).toBe(true);
    expect(termCovers(term, '2027-08-31')).toBe(true);
    expect(termCovers(term, '2027-09-01')).toBe(false);
    expect(termsOverlap(term, { startsOn: '2027-08-31', endsOn: '2028-08-30' })).toBe(true);
    expect(termsOverlap(term, { startsOn: '2027-09-01', endsOn: '2028-08-31' })).toBe(false);
  });
});

describe('the binder template', () => {
  const seat = { name: 'Treasurer', workspaceId: 'w1', id: 's1' };

  test('has how to do the job, contacts, recurring dates, where passwords are kept and what the seat owns', () => {
    const text = binderText(seat);
    const headings = [...text.matchAll(/^## (.+)$/gm)].map((match) => match[1]);
    expect(headings).toEqual([
      'How to do the job',
      'Contacts',
      'Recurring dates',
      'Where passwords are kept',
      'What this seat owns',
    ]);
    expect(text.startsWith('# Binder: Treasurer\n')).toBe(true);
  });

  test('says passwords are not kept in it, only where they are', () => {
    expect(binderText(seat)).toContain('Passwords are NOT kept in this binder.');
    expect(binderText(seat, 'es')).toContain('Las contraseñas NO se guardan en esta carpeta.');
  });

  test('links to the seat’s page, where what it owns is listed', () => {
    expect(seatPath('w1', 's1')).toBe('/workspaces/w1/seats/s1');
    expect(binderText(seat)).toContain('(/workspaces/w1/seats/s1)');
  });

  test('is titled in the maker’s language, with no dashes', () => {
    expect(binderTitle('Treasurer')).toBe('Binder: Treasurer');
    expect(binderTitle('Tesorería', 'es')).toBe('Carpeta: Tesorería');
    for (const text of [binderText(seat), binderText(seat, 'es')]) {
      expect(text).not.toMatch(/[–—]/);
    }
  });
});

describe('a seat as the work shows its owner', () => {
  const seat = { name: 'Treasurer', archived: false, holderId: 'u1', holderName: 'Dana' };

  test('the seat and its holder today: Treasurer (Dana)', () => {
    expect(seatOwnerLabel(seat)).toBe('Treasurer (Dana)');
    expect(seatOwnerLabel(seat, 'es')).toBe('Treasurer (Dana)');
  });

  test('says so when nobody holds it, or it is archived', () => {
    expect(seatOwnerLabel({ ...seat, holderId: null, holderName: null })).toBe(
      'Treasurer (nobody holds it)',
    );
    expect(seatOwnerLabel({ ...seat, archived: true })).toBe('Treasurer (archived)');
  });

  test('seats in use first by name when in the same place, the archived last; only those in use are offered', () => {
    const at = '2026-09-01T10:00:00Z';
    const seats = [
      { id: '3', name: 'secretary', archivedAt: null, position: 0, createdAt: at },
      {
        id: '1',
        name: 'Historian',
        archivedAt: '2026-01-01T00:00:00Z',
        position: 0,
        createdAt: at,
      },
      { id: '2', name: 'President', archivedAt: null, position: 0, createdAt: at },
    ];
    expect(sortSeats(seats).map((s) => s.name)).toEqual(['President', 'secretary', 'Historian']);
    expect(seatsToGive(seats).map((s) => s.name)).toEqual(['President', 'secretary']);
  });

  test('seats in the same place keep the order they were added', () => {
    const seats = [
      {
        id: 'a',
        name: 'Treasurer',
        archivedAt: null,
        position: 0,
        createdAt: '2026-09-01T10:00:00.002Z',
      },
      {
        id: 'b',
        name: 'President',
        archivedAt: null,
        position: 0,
        createdAt: '2026-09-01T10:00:00.001Z',
      },
      {
        id: 'c',
        name: 'Events lead',
        archivedAt: null,
        position: 0,
        createdAt: '2026-09-01T10:00:00.003Z',
      },
    ];
    expect(sortSeats(seats).map((s) => s.name)).toEqual(['President', 'Treasurer', 'Events lead']);
  });

  test('a seat’s place in the list comes before when it was added', () => {
    const at = '2026-09-01T10:00:00Z';
    const seats = [
      { id: 'a', name: 'President', archivedAt: null, position: 2, createdAt: at },
      {
        id: 'b',
        name: 'Social chair',
        archivedAt: null,
        position: 1,
        createdAt: '2026-10-01T10:00:00Z',
      },
      { id: 'c', name: 'Treasurer', archivedAt: null, position: 0, createdAt: at },
    ];
    expect(seatsToGive(seats).map((s) => s.name)).toEqual([
      'Treasurer',
      'Social chair',
      'President',
    ]);
  });

  test('a term’s days carry their year', () => {
    expect(termDay('2027-07-31')).toBe('31 Jul 2027');
    expect(termRange({ startsOn: '2026-08-01', endsOn: '2027-07-31' })).toBe(
      '1 Aug 2026 to 31 Jul 2027',
    );
  });
});

describe('the trail’s lines', () => {
  test('a seat by name, and whose term began or ended, from its personal fields', () => {
    expect(describeEvent('seat.created', { name: 'Treasurer' })).toBe('added the seat Treasurer');
    expect(describeEvent('seat.archived', { name: 'Historian' })).toBe(
      'archived the seat Historian',
    );
    expect(
      describeEvent('seat.term_started', {
        name: 'Treasurer',
        startsOn: '2027-09-01',
        username: 'eli',
      }),
    ).toBe('gave the seat Treasurer to @eli from 2027-09-01');
    expect(
      describeEvent('seat.term_ended', {
        name: 'Treasurer',
        endsOn: '2027-08-31',
        username: 'dana',
      }),
    ).toBe('ended @dana’s term as Treasurer on 2027-08-31');
  });

  test('work given to a seat, or taken back, with what it was', () => {
    expect(describeEvent('seat.owner_set', { seat: 'Treasurer', seatId: 's1', key: 'WEB-4' })).toBe(
      'gave it to the seat Treasurer · WEB-4',
    );
    expect(describeEvent('seat.owner_set', { seat: null, seatId: null, title: 'Budget' })).toBe(
      'took it back from its seat · Budget',
    );
    // A decision's history line has no payload.
    expect(describeEvent('seat.owner_set', {})).toBe('changed the seat that owns it');
  });
});
