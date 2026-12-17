import { describe, expect, test } from 'bun:test';
import { dueAfterThis } from '@robis/web/features/issues/due-risk.ts';

describe('a blocker due after the issue waiting on it', () => {
  test('an open blocker due later is pointed out; the same day or earlier is not', () => {
    expect(dueAfterThis({ status: 'TODO', dueOn: '2027-01-09' }, '2027-01-07')).toBe(true);
    expect(dueAfterThis({ status: 'IN_PROGRESS', dueOn: '2027-01-07' }, '2027-01-07')).toBe(false);
    expect(dueAfterThis({ status: 'TODO', dueOn: '2027-01-02' }, '2027-01-07')).toBe(false);
  });

  test('nothing is said without both days, or once the blocker is finished', () => {
    expect(dueAfterThis({ status: 'TODO', dueOn: null }, '2027-01-07')).toBe(false);
    expect(dueAfterThis({ status: 'TODO', dueOn: '2027-01-09' }, null)).toBe(false);
    expect(dueAfterThis({ status: 'TODO', dueOn: '2027-01-09' }, undefined)).toBe(false);
    expect(dueAfterThis({ status: 'DONE', dueOn: '2027-01-09' }, '2027-01-07')).toBe(false);
    expect(dueAfterThis({ status: 'CANCELED', dueOn: '2027-01-09' }, '2027-01-07')).toBe(false);
  });
});
