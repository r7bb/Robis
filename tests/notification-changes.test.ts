import { describe, expect, test } from 'bun:test';
import { contracts, NOTIFICATION_CHANGES } from '@robis/shared';

/**
 * The notifications list is checked against its contract on the way out,
 * so one notice whose `change` the contract does not know would turn the
 * whole inbox into an error. Reimbursement notices (`to_pay`, `paid` and
 * the rest) and a sign-up sheet's reminder (`tomorrow`) once did just that.
 */
const list = contracts['notifications.list'].response as unknown as {
  shape: {
    notifications: {
      element: { shape: { payload: { safeParse(v: unknown): { success: boolean } } } };
    };
  };
};
const payload = list.shape.notifications.element.shape.payload;

describe('the change a notice carries', () => {
  test.each([
    'waiting',
    'approved',
    'to_pay',
    'sent_back',
    'paid',
    'tomorrow',
    'poll',
    'scheduled',
    'resolution_open',
    'resolution_closing',
    'resolution_passed',
    'resolution_failed',
    'resolution_lapsed',
  ])('%s is one the notifications list knows', (change) => {
    expect(NOTIFICATION_CHANGES).toContain(change as (typeof NOTIFICATION_CHANGES)[number]);
  });

  test('every change the list knows passes its check', () => {
    for (const change of NOTIFICATION_CHANGES) {
      expect([change, payload.safeParse({ change }).success]).toEqual([change, true]);
    }
  });

  test('an unknown change is still refused, so a new one is named first', () => {
    expect(payload.safeParse({ change: 'teleported' }).success).toBe(false);
  });
});
