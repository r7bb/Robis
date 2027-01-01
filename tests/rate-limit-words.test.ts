import { afterEach, describe, expect, test } from 'bun:test';
import { type ApiError, api } from '@robis/web/lib/api.ts';
import { rateLimitedWords, retryAfterSeconds } from '@robis/web/lib/rate-limit-words.ts';

/**
 * A refusal for too many requests says how long to wait, from the
 * server's Retry-After, in the reader's language: "Try again shortly"
 * left someone on the try page, or signing in, guessing.
 */
describe('retryAfterSeconds', () => {
  test.each([
    ['30', 30],
    ['0', 0],
    [' 90 ', 90],
    ['1.5', null],
    ['-4', null],
    ['soon', null],
    ['', null],
    [null, null],
  ] as const)('%p reads as %p', (header, seconds) => {
    expect(retryAfterSeconds(header)).toBe(seconds);
  });
});

describe('rateLimitedWords', () => {
  test.each([
    [null, 'Too many requests. Try again shortly.'],
    [0, 'Too many requests. Try again in a moment.'],
    [1, 'Too many requests. Try again in 1 second.'],
    [45, 'Too many requests. Try again in 45 seconds.'],
    [60, 'Too many requests. Try again in 1 minute.'],
    [61, 'Too many requests. Try again in 2 minutes.'],
    [3599, 'Too many requests. Try again in 60 minutes.'],
    [3600, 'Too many requests. Try again in 1 hour.'],
    [3601, 'Too many requests. Try again in 2 hours.'],
  ] as const)('English, %p seconds', (seconds, words) => {
    expect(rateLimitedWords('en', seconds)).toBe(words);
  });

  test.each([
    [null, 'Demasiadas solicitudes. Vuelve a intentarlo en breve.'],
    [1, 'Demasiadas solicitudes. Vuelve a intentarlo en 1 segundo.'],
    [45, 'Demasiadas solicitudes. Vuelve a intentarlo en 45 segundos.'],
    [120, 'Demasiadas solicitudes. Vuelve a intentarlo en 2 minutos.'],
    [7200, 'Demasiadas solicitudes. Vuelve a intentarlo en 2 horas.'],
  ] as const)('Spanish, %p seconds', (seconds, words) => {
    expect(rateLimitedWords('es', seconds)).toBe(words);
  });
});

describe('api() on a 429', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  function answer(status: number, body: object, headers: Record<string, string>) {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify(body), { status, headers })) as unknown as typeof fetch;
  }

  async function refusal(): Promise<ApiError> {
    try {
      await api('/anything');
    } catch (error) {
      return error as ApiError;
    }
    throw new Error('no refusal');
  }

  test('says how long to wait from Retry-After', async () => {
    answer(
      429,
      { error: 'rate_limited', message: 'Too many requests. Try again shortly.' },
      {
        'retry-after': '540',
      },
    );
    const error = await refusal();
    expect(error.status).toBe(429);
    expect(error.code).toBe('rate_limited');
    expect(error.message).toBe('Too many requests. Try again in 9 minutes.');
  });

  test('keeps a route’s own words when it gives no Retry-After', async () => {
    answer(
      429,
      {
        error: 'rate_limited',
        message: 'This form has had a lot of requests in the last hour. Try again later.',
      },
      {},
    );
    expect((await refusal()).message).toBe(
      'This form has had a lot of requests in the last hour. Try again later.',
    );
  });

  test('keeps a route’s own words for another kind of 429', async () => {
    answer(
      429,
      {
        error: 'sign_in_wait',
        message:
          'Too many wrong passwords for this address. Try again in 30 seconds, or reset your password.',
      },
      { 'retry-after': '30' },
    );
    expect((await refusal()).message).toBe(
      'Too many wrong passwords for this address. Try again in 30 seconds, or reset your password.',
    );
  });

  test('keeps any other refusal as the server said it', async () => {
    answer(409, { error: 'no_recipients', message: 'Nobody would get the papers.' }, {});
    const error = await refusal();
    expect([error.status, error.message]).toEqual([409, 'Nobody would get the papers.']);
  });
});
