import { describe, expect, test } from 'bun:test';
import {
  addReceipts,
  dayAfter,
  dayWords,
  RECEIPT_MAX_BYTES,
  receiptProblem,
  type StatusFacts,
  sinceWords,
  statusLine,
} from '@robis/web/features/reimbursements/reimbursement-model.ts';

// A Thursday: two days after Tuesday 29 December 2026.
const TODAY = '2026-12-31';

const facts = (over: Partial<StatusFacts>): StatusFacts => ({
  state: 'submitted',
  waitingOn: null,
  paidOn: null,
  requesterName: 'Ada',
  ...over,
});

describe('statusLine', () => {
  test('a draft says it has not been sent', () => {
    expect(statusLine(facts({ state: 'draft' }), { mine: true, today: TODAY })).toBe(
      'Draft, not sent yet',
    );
  });

  test('a submitted request names the seat and the weekday it reached it', () => {
    const waiting = facts({ waitingOn: { seatName: 'Treasurer', sinceDay: '2026-12-29' } });
    expect(statusLine(waiting, { mine: true, today: TODAY })).toBe(
      'With the Treasurer since Tuesday',
    );
  });

  test('a submitted request with no seat waiting still reads plainly', () => {
    expect(statusLine(facts({}), { mine: false, today: TODAY })).toBe('Waiting for approval');
  });

  test('sent back reads "to you" for the requester and names them for anyone else', () => {
    const back = facts({ state: 'sent_back' });
    expect(statusLine(back, { mine: true, today: TODAY })).toBe('Sent back to you');
    expect(statusLine(back, { mine: false, today: TODAY })).toBe('Sent back to Ada');
  });

  test('sent back to a deleted account names a former member', () => {
    const back = facts({ state: 'sent_back', requesterName: null });
    expect(statusLine(back, { mine: false, today: TODAY })).toBe('Sent back to Former member');
  });

  test('approved says it waits to be paid', () => {
    expect(statusLine(facts({ state: 'approved' }), { mine: true, today: TODAY })).toBe(
      'Approved, waiting to be paid',
    );
  });

  test('paid names the day, with its year when it is not this year', () => {
    const paid = facts({ state: 'paid', paidOn: '2026-01-03' });
    expect(statusLine(paid, { mine: true, today: TODAY })).toBe('Paid on 3 January');
    expect(statusLine(paid, { mine: true, today: '2027-01-05' })).toBe('Paid on 3 January 2026');
    expect(statusLine(facts({ state: 'paid' }), { mine: true, today: TODAY })).toBe('Paid');
  });

  test('withdrawn says so', () => {
    expect(statusLine(facts({ state: 'withdrawn' }), { mine: false, today: TODAY })).toBe(
      'Withdrawn',
    );
  });

  test('speaks Spanish', () => {
    const waiting = facts({ waitingOn: { seatName: 'Tesorería', sinceDay: '2026-12-29' } });
    expect(statusLine(waiting, { mine: true, today: TODAY, locale: 'es' })).toBe(
      'Con Tesorería desde el martes',
    );
    expect(
      statusLine(facts({ state: 'draft' }), { mine: true, today: TODAY, locale: 'es' }),
    ).not.toBe('Draft, not sent yet');
  });
});

describe('sinceWords', () => {
  test('today is "today"', () => {
    expect(sinceWords(TODAY, TODAY)).toBe('today');
  });

  test('within six days, the weekday', () => {
    expect(sinceWords('2026-12-25', TODAY)).toBe('Friday');
  });

  test('a week or more ago, the day', () => {
    expect(sinceWords('2026-12-24', TODAY)).toBe('24 December');
  });
});

describe('dayWords', () => {
  test('leaves the year off this year and puts it on any other', () => {
    expect(dayWords('2026-03-09', TODAY)).toBe('9 March');
    expect(dayWords('2025-03-09', TODAY)).toBe('9 March 2025');
  });
});

describe('dayAfter', () => {
  test('crosses a month and a year', () => {
    expect(dayAfter('2026-12-31')).toBe('2027-01-01');
    expect(dayAfter('2028-02-28')).toBe('2028-02-29');
  });
});

describe('receiptProblem', () => {
  test('takes images and PDFs within the size', () => {
    expect(receiptProblem({ type: 'image/jpeg', size: 1000 })).toBeNull();
    expect(receiptProblem({ type: 'application/pdf', size: RECEIPT_MAX_BYTES })).toBeNull();
  });

  test('refuses other kinds of file', () => {
    expect(receiptProblem({ type: 'text/plain', size: 10 })).toBe('reimburse.form.receiptType');
  });

  test('refuses a PDF over the size; a large photo is redrawn smaller instead', () => {
    expect(receiptProblem({ type: 'application/pdf', size: RECEIPT_MAX_BYTES + 1 })).toBe(
      'reimburse.form.receiptSize',
    );
    expect(receiptProblem({ type: 'image/heic', size: RECEIPT_MAX_BYTES + 1 })).toBeNull();
  });
});

describe('the receipts picked for a new request', () => {
  const file = (name: string, size = 100, lastModified = 1) => ({ name, size, lastModified });

  test('a second pick adds to the first, and the same file picked again is not added twice', () => {
    const first = addReceipts([], [file('till.jpg'), file('bus.pdf', 2000)]);
    expect(first.map((f) => f.name)).toEqual(['till.jpg', 'bus.pdf']);
    const again = addReceipts(first, [file('till.jpg'), file('taxi.png')]);
    expect(again.map((f) => f.name)).toEqual(['till.jpg', 'bus.pdf', 'taxi.png']);
    // Same name, another file (another size or day): both kept.
    expect(addReceipts(again, [file('till.jpg', 300)])).toHaveLength(4);
  });

  test('leaves the list it was given as it was', () => {
    const kept = [file('till.jpg')];
    addReceipts(kept, [file('bus.pdf')]);
    expect(kept).toHaveLength(1);
  });
});
