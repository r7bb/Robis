import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { closeHarness, createActor, request, resetDatabase } from './harness.ts';

beforeEach(resetDatabase);
afterAll(closeHarness);

type Answer = { quietHours: { from: string; until: string; zone: string } | null };
/** A quiet hours answer's body, as the contract shapes it. */
const answer = async (response: ReturnType<typeof request>) => (await response).json() as Answer;

describe('your quiet hours', () => {
  test('none at first; set, read back in your zone; cleared, none again', async () => {
    const me = await createActor('Me');
    expect(await answer(request('/me/quiet-hours', { actor: me }))).toEqual({ quietHours: null });

    const set = await request('/me/quiet-hours', {
      method: 'PUT',
      actor: me,
      payload: { from: '22:00', until: '07:30', zone: 'europe/london' },
    });
    expect(set.statusCode).toBe(200);
    const expected = { quietHours: { from: '22:00', until: '07:30', zone: 'Europe/London' } };
    expect(set.json() as Answer).toEqual(expected);
    expect(await answer(request('/me/quiet-hours', { actor: me }))).toEqual(expected);

    const cleared = await request('/me/quiet-hours', { method: 'DELETE', actor: me });
    expect(cleared.json() as Answer).toEqual({ quietHours: null });
    expect(await answer(request('/me/quiet-hours', { actor: me }))).toEqual({ quietHours: null });
  });

  test('yours alone: someone else’s are not read or changed', async () => {
    const me = await createActor('Me');
    const other = await createActor('Other');
    await request('/me/quiet-hours', {
      method: 'PUT',
      actor: me,
      payload: { from: '22:00', until: '07:00', zone: 'UTC' },
    });
    expect(await answer(request('/me/quiet-hours', { actor: other }))).toEqual({
      quietHours: null,
    });
  });

  test('refused: not a clock time, not a zone, a stretch of no length, signed out', async () => {
    const me = await createActor('Me');
    const put = (payload: unknown) =>
      request('/me/quiet-hours', { method: 'PUT', actor: me, payload });
    expect((await put({ from: '24:00', until: '07:00', zone: 'UTC' })).statusCode).toBe(400);
    expect((await put({ from: '9pm', until: '07:00', zone: 'UTC' })).statusCode).toBe(400);
    expect((await put({ from: '22:00', until: '07:00', zone: 'Mars/Base' })).statusCode).toBe(400);
    expect((await put({ from: '22:00', until: '22:00', zone: 'UTC' })).statusCode).toBe(400);
    expect((await request('/me/quiet-hours')).statusCode).toBe(401);
  });
});
