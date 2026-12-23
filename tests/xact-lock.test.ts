import { afterAll, describe, expect, test } from 'bun:test';
import { holdLock } from '@robis/database';
import { closeHarness, getHarness } from './harness.ts';

/**
 * `holdLock` makes a second writer with the same key wait for the first
 * transaction to end, and lets a writer with another key straight through.
 */

afterAll(closeHarness);

const HOLD_MS = 300;

describe('holdLock', () => {
  test('a second transaction with the same key waits for the first to end', async () => {
    const { db } = await getHarness();
    const order: string[] = [];
    let held!: () => void;
    const lockTaken = new Promise<void>((resolve) => {
      held = resolve;
    });

    const first = db.transaction(async (tx) => {
      await holdLock(tx, 'xact-lock-test:same');
      held();
      await Bun.sleep(HOLD_MS);
      order.push('first done');
    });
    await lockTaken;
    const second = db.transaction(async (tx) => {
      await holdLock(tx, 'xact-lock-test:same');
      order.push('second in');
    });
    await Promise.all([first, second]);

    expect(order).toEqual(['first done', 'second in']);
  });

  test('another key does not wait', async () => {
    const { db } = await getHarness();
    const order: string[] = [];
    let held!: () => void;
    const lockTaken = new Promise<void>((resolve) => {
      held = resolve;
    });

    const first = db.transaction(async (tx) => {
      await holdLock(tx, 'xact-lock-test:one');
      held();
      await Bun.sleep(HOLD_MS);
      order.push('first done');
    });
    await lockTaken;
    const second = db.transaction(async (tx) => {
      await holdLock(tx, 'xact-lock-test:two');
      order.push('second in');
    });
    await Promise.all([first, second]);

    expect(order).toEqual(['second in', 'first done']);
  });
});
