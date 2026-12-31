import { describe, expect, test } from 'bun:test';
import {
  DOCUMENT_REVIEW_MONTHS_MAX,
  DOCUMENT_REVIEW_SOON_DAYS,
  documentReviewSchema,
  reviewDueOn,
  reviewStanding,
} from '@robis/shared';

describe('reviewDueOn', () => {
  test.each([
    ['2027-01-15', 6, '2027-07-15'],
    ['2027-01-31', 1, '2027-02-28'],
    ['2028-01-31', 1, '2028-02-29'],
    ['2027-08-31', 12, '2028-08-31'],
    ['2027-11-30', 3, '2028-02-29'],
  ])('from %s every %i months is due on %s', (from, months, due) => {
    expect(reviewDueOn(from, months)).toBe(due);
  });
});

describe('reviewStanding', () => {
  test('a review far ahead is in order', () => {
    expect(reviewStanding('2027-09-01', '2027-06-01')).toBe('ok');
  });

  test(`a review within ${DOCUMENT_REVIEW_SOON_DAYS} days is soon`, () => {
    expect(reviewStanding('2027-06-10', '2027-06-01')).toBe('soon');
    expect(reviewStanding('2027-06-01', '2027-06-01')).toBe('soon');
  });

  test('a review past its day is due', () => {
    expect(reviewStanding('2027-05-31', '2027-06-01')).toBe('due');
  });
});

describe('documentReviewSchema', () => {
  test('takes a whole number of months in range, or null to stop', () => {
    expect(documentReviewSchema.parse({ everyMonths: 6 })).toEqual({ everyMonths: 6 });
    expect(documentReviewSchema.parse({ everyMonths: null })).toEqual({ everyMonths: null });
  });

  test.each([0, DOCUMENT_REVIEW_MONTHS_MAX + 1, 2.5])('refuses %p months', (months) => {
    expect(documentReviewSchema.safeParse({ everyMonths: months }).success).toBe(false);
  });
});
