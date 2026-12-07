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

type PauseAnswer = { pausedUntil: string | null };
const pauseAnswer = async (response: ReturnType<typeof request>) =>
  (await response).json() as PauseAnswer;

describe('pausing your pushes', () => {
  const ahead = (ms: number) => new Date(Date.now() + ms).toISOString();

  test('not paused at first; paused until a time, read back; resumed, not paused', async () => {
    const me = await createActor('Me');
    expect(await pauseAnswer(request('/me/push-pause', { actor: me }))).toEqual({
      pausedUntil: null,
    });
    const until = ahead(3_600_000);
    const set = await request('/me/push-pause', {
      method: 'PUT',
      actor: me,
      payload: { until },
    });
    expect(set.statusCode).toBe(200);
    expect(set.json() as PauseAnswer).toEqual({ pausedUntil: until });
    expect(await pauseAnswer(request('/me/push-pause', { actor: me }))).toEqual({
      pausedUntil: until,
    });
    const resumed = await request('/me/push-pause', { method: 'DELETE', actor: me });
    expect(resumed.json() as PauseAnswer).toEqual({ pausedUntil: null });
  });

  test('refused: a time passed, more than a week ahead, not a time, signed out', async () => {
    const me = await createActor('Me');
    const put = (until: unknown) =>
      request('/me/push-pause', { method: 'PUT', actor: me, payload: { until } });
    expect((await put(ahead(-1000))).statusCode).toBe(400);
    expect((await put(ahead(8 * 24 * 3_600_000))).statusCode).toBe(400);
    expect((await put('tonight')).statusCode).toBe(400);
    expect((await request('/me/push-pause')).statusCode).toBe(401);
  });
});
