import { describe, expect, test } from 'bun:test';
import {
  dayDateLinks,
  orgDateAnchor,
  splitAround,
} from '@robis/web/features/org-dates/day-date-links.ts';

/**
 * The Your day line for a yearly date (O7): the date links to itself on
 * the Yearly dates page, and the seat it is for links to the seat's page,
 * as two separate links, never one inside the other.
 */

const WORKSPACE = '11111111-1111-4111-8111-111111111111';
const DATE = '22222222-2222-4222-8222-222222222222';
const SEAT = '33333333-3333-4333-8333-333333333333';

describe('the links of a date on Your day', () => {
  test('a seat’s date links to that date on Yearly dates and to the seat’s page', () => {
    expect(dayDateLinks({ id: DATE, workspaceId: WORKSPACE, seatId: SEAT })).toEqual({
      date: `/workspaces/${WORKSPACE}/seats/dates#date-${DATE}`,
      seat: `/workspaces/${WORKSPACE}/seats/${SEAT}`,
    });
  });

  test('a date for everyone links to the date and to no seat', () => {
    expect(dayDateLinks({ id: DATE, workspaceId: WORKSPACE, seatId: null })).toEqual({
      date: `/workspaces/${WORKSPACE}/seats/dates#date-${DATE}`,
      seat: null,
    });
  });

  test('the link’s hash is the id the date’s row carries on the Yearly dates page', () => {
    const { date } = dayDateLinks({ id: DATE, workspaceId: WORKSPACE, seatId: SEAT });
    expect(new URL(date, 'https://example.test').hash).toBe(`#${orgDateAnchor(DATE)}`);
  });

  test('ids are kept to their place in the path', () => {
    const odd = dayDateLinks({ id: DATE, workspaceId: 'a/b?c', seatId: 'd#e' });
    expect(odd.date).toBe(`/workspaces/a%2Fb%3Fc/seats/dates#date-${DATE}`);
    expect(odd.seat).toBe('/workspaces/a%2Fb%3Fc/seats/d%23e');
  });

  test('the line splits around the seat, in English and Spanish', () => {
    expect(splitAround('As {seat}, Student Senate', '{seat}')).toEqual({
      before: 'As ',
      after: ', Student Senate',
    });
    expect(splitAround('Como {seat}, Senado', '{seat}')).toEqual({
      before: 'Como ',
      after: ', Senado',
    });
    expect(splitAround('For everyone, Senate', '{seat}')).toBeNull();
  });
});
