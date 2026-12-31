import { describe, expect, test } from 'bun:test';
import {
  DOCUMENT_REVIEW_MONTHS_MAX,
  DOCUMENT_REVIEW_SOON_DAYS,
  documentReviewSchema,
  reviewDueOn,
  reviewStanding,
} from '@robis/shared';
import {
  reviewOf,
  reviewRegister,
  reviewsComingUp,
} from '@robis/web/features/documents/review-model.ts';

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

describe('reviewOf and reviewsComingUp', () => {
  // Midday, so the reader's own day is the same as the date written here.
  const doc = (id: string, from: string, months: number) => ({
    id,
    reviewMonths: months,
    reviewFrom: `${from}T12:00:00Z`,
    reviewedAt: null,
  });

  test('a document with no cycle has no review', () => {
    expect(
      reviewOf({ reviewMonths: null, reviewFrom: null, reviewedAt: null }, '2027-06-01'),
    ).toBeNull();
  });

  test('keeps what is due or coming up, soonest first, and leaves the rest', () => {
    const shown = reviewsComingUp(
      [
        doc('later', '2027-05-20', 12),
        doc('soon', '2027-05-08', 1),
        doc('overdue', '2027-04-20', 1),
      ],
      '2027-06-01',
    );
    expect(shown.map(({ doc: d, review }) => [d.id, review.standing, review.dueOn])).toEqual([
      ['overdue', 'due', '2027-05-20'],
      ['soon', 'soon', '2027-06-08'],
    ]);
  });
});

describe('reviewRegister', () => {
  const doc = (id: string, from: string | null, months: number | null, draft = false) => ({
    id,
    draft,
    reviewMonths: months,
    reviewFrom: from === null ? null : `${from}T12:00:00Z`,
    reviewedAt: null,
  });

  test('lists every published document on a cycle, the one due first at the top', () => {
    const shown = reviewRegister(
      [
        doc('later', '2027-05-20', 12),
        doc('none', null, null),
        doc('overdue', '2027-04-20', 1),
        doc('soon', '2027-05-08', 1),
      ],
      '2027-06-01',
    );
    expect(shown.map(({ doc: d, review }) => [d.id, review.standing])).toEqual([
      ['overdue', 'due'],
      ['soon', 'soon'],
      ['later', 'ok'],
    ]);
  });

  test('leaves out a draft, which has no review yet', () => {
    expect(reviewRegister([doc('draft', '2027-05-20', 12, true)], '2027-06-01')).toEqual([]);
  });
});
