import { describe, expect, test } from 'bun:test';
import { yearbookEvent } from '@robis/api/yearbook-events';

/**
 * A yearbook's events (X4), worked out from one sign-up sheet's rows with
 * no database: its shifts, every place on them, the places taken (the
 * waitlist holds none) and the hours credited, each credit its shift's
 * hours. Totals only: nothing about who signed up comes in or goes out.
 */

const SHEET = { title: 'Food bank morning', heldOn: '2026-12-20', place: 'St Mary’s hall' };
const CREDITED = new Date('2026-12-21T09:00:00Z');

/** Sorting tins: 2 places, 3 hours. Clearing up: 1 place, 1.5 hours. */
const SHIFTS = [
  { id: 'tins', spots: 2, quarters: 12 },
  { id: 'clearing', spots: 1, quarters: 6 },
];

const signup = (
  shiftId: string,
  { waitlisted = false, credited = false, withdrawn = false } = {},
) => ({
  shiftId,
  waitlisted,
  creditedAt: credited ? CREDITED : null,
  serviceHoursId: credited && !withdrawn ? `hours-${shiftId}` : null,
});

describe('a yearbook event', () => {
  test('counts its shifts, every place on them and the places taken, not the waitlist', () => {
    const event = yearbookEvent(SHEET, SHIFTS, [
      signup('tins'),
      signup('tins'),
      signup('tins', { waitlisted: true }),
      signup('clearing', { waitlisted: true }),
    ]);
    expect(event).toEqual({
      title: 'Food bank morning',
      heldOn: '2026-12-20',
      place: 'St Mary’s hall',
      shifts: 2,
      places: 3,
      taken: 2,
      hoursCredited: 0,
    });
  });

  test('adds up the hours credited, each credit its own shift’s hours', () => {
    const event = yearbookEvent(SHEET, SHIFTS, [
      signup('tins', { credited: true }),
      signup('tins'),
      signup('clearing', { credited: true }),
    ]);
    expect(event.hoursCredited).toBe(4.5);
    expect(event.taken).toBe(3);
  });

  test('leaves out a credit whose service hours entry has since gone', () => {
    const event = yearbookEvent(SHEET, SHIFTS, [
      signup('tins', { credited: true }),
      signup('clearing', { credited: true, withdrawn: true }),
    ]);
    expect(event.hoursCredited).toBe(3);
    expect(event.taken).toBe(2);
  });

  test('counts no sign-up on a shift that is not this sheet’s', () => {
    const event = yearbookEvent(SHEET, SHIFTS, [
      signup('tins'),
      signup('another-sheets-shift', { credited: true }),
    ]);
    expect(event).toMatchObject({ taken: 1, hoursCredited: 0 });
  });

  test('with nobody signed up and no place given, reads as nothing taken', () => {
    const event = yearbookEvent({ ...SHEET, place: null }, SHIFTS.slice(0, 1), []);
    expect(event).toEqual({
      title: 'Food bank morning',
      heldOn: '2026-12-20',
      place: null,
      shifts: 1,
      places: 2,
      taken: 0,
      hoursCredited: 0,
    });
  });

  test('says nothing of who signed up', () => {
    // A row that carries more than it should still gives back totals alone.
    const rows = [{ ...signup('tins', { credited: true }), memberId: 'person-1', name: 'Ines' }];
    const event = yearbookEvent(SHEET, SHIFTS, rows);
    expect(Object.keys(event).sort()).toEqual([
      'heldOn',
      'hoursCredited',
      'place',
      'places',
      'shifts',
      'taken',
      'title',
    ]);
    expect(JSON.stringify(event)).not.toContain('Ines');
    expect(JSON.stringify(event)).not.toContain('person-1');
  });
});
