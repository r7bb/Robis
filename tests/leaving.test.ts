import { describe, expect, test } from 'bun:test';
import { beginLeaving, LEAVE_MS } from '@robis/web/lib/leaving.ts';

/*
 * A dialog or panel plays a short way out before it closes, rather than
 * vanishing: it is marked `data-leaving` (which globals.css animates) and
 * closed once that has played. With reduced motion, or with nothing to
 * animate, it closes at once.
 */

function fakeTimer() {
  const pending: { run: () => void; ms: number; cancelled: boolean }[] = [];
  return {
    pending,
    wait(run: () => void, ms: number) {
      const entry = { run, ms, cancelled: false };
      pending.push(entry);
      return () => {
        entry.cancelled = true;
      };
    },
    flush() {
      for (const entry of pending) if (!entry.cancelled) entry.run();
    },
  };
}

describe('beginLeaving', () => {
  test('marks the element and closes it once the way out has played', () => {
    const element = { dataset: {} as DOMStringMap };
    const timer = fakeTimer();
    let closed = 0;

    beginLeaving(element, { reduced: false, wait: timer.wait }, () => closed++);

    expect(element.dataset.leaving).toBe('');
    expect(closed).toBe(0);
    expect(timer.pending[0]?.ms).toBe(LEAVE_MS);
    timer.flush();
    expect(closed).toBe(1);
  });

  test('closes at once with reduced motion, unmarked', () => {
    const element = { dataset: {} as DOMStringMap };
    const timer = fakeTimer();
    let closed = 0;

    beginLeaving(element, { reduced: true, wait: timer.wait }, () => closed++);

    expect(closed).toBe(1);
    expect(element.dataset.leaving).toBeUndefined();
    expect(timer.pending).toHaveLength(0);
  });

  test('closes at once when there is nothing on the page to animate', () => {
    let closed = 0;
    beginLeaving(null, { reduced: false, wait: fakeTimer().wait }, () => closed++);
    expect(closed).toBe(1);
  });

  test('a second press while leaving does not close it twice', () => {
    const element = { dataset: {} as DOMStringMap };
    const timer = fakeTimer();
    let closed = 0;

    beginLeaving(element, { reduced: false, wait: timer.wait }, () => closed++);
    const again = beginLeaving(element, { reduced: false, wait: timer.wait }, () => closed++);
    timer.flush();

    expect(again).toBeNull();
    expect(closed).toBe(1);
  });

  test('cancelled before it has played, it never closes', () => {
    const element = { dataset: {} as DOMStringMap };
    const timer = fakeTimer();
    let closed = 0;

    const cancel = beginLeaving(element, { reduced: false, wait: timer.wait }, () => closed++);
    cancel?.();
    timer.flush();

    expect(closed).toBe(0);
  });

  test('is quicker than the way in, so closing never feels slow', () => {
    expect(LEAVE_MS).toBeLessThanOrEqual(230);
  });
});
