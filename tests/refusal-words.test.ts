import { afterEach, describe, expect, test } from 'bun:test';
import { type ApiError, api, isRefusal } from '@robis/web/lib/api.ts';
import { setFormatLocale } from '@robis/web/lib/i18n/format.ts';
import {
  genericRefusalWords,
  rateLimitedWords,
  retryAfterSeconds,
} from '@robis/web/lib/refusal-words.ts';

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

/**
 * The refusals anyone may meet (not signed in, not allowed, not found, a
 * clash with someone else's change, a failure on the server) come from the
 * server in English. A reader in another language gets them in theirs; an
 * English reader keeps the server's words, which name the thing ("Meeting
 * not found").
 */
describe('genericRefusalWords', () => {
  test.each([
    ['unauthorized', 'Inicia sesión para continuar.'],
    ['forbidden', 'No tienes permiso para hacer eso.'],
    ['not_found', 'No se encontró lo que buscabas.'],
    ['try_again', 'Otra persona estaba cambiando esto en el mismo momento. Vuelve a intentarlo.'],
    ['internal_error', 'Robis no pudo terminar eso. Vuelve a intentarlo.'],
  ] as const)('Spanish, %s', (code, words) => {
    expect(genericRefusalWords('es', code)).toBe(words);
  });

  test('none for English, whose readers keep the server’s words', () => {
    expect(genericRefusalWords('en', 'not_found')).toBeNull();
    expect(genericRefusalWords('en', 'forbidden')).toBeNull();
  });

  test('none for a refusal with its own code', () => {
    expect(genericRefusalWords('es', 'no_recipients')).toBeNull();
    expect(genericRefusalWords('es', 'bad_request')).toBeNull();
  });
});

describe('api() for a Spanish reader', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
    setFormatLocale('en', []);
  });

  function answer(status: number, body: object, headers: Record<string, string> = {}) {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify(body), { status, headers })) as unknown as typeof fetch;
  }

  async function words(): Promise<string> {
    try {
      await api('/anything');
    } catch (error) {
      return (error as ApiError).message;
    }
    throw new Error('no refusal');
  }

  test('a meeting not found says so in Spanish', async () => {
    setFormatLocale('es', []);
    answer(404, { error: 'not_found', message: 'Meeting not found' });
    expect(await words()).toBe('No se encontró lo que buscabas.');
  });

  test('a wait says how long in Spanish', async () => {
    setFormatLocale('es', []);
    answer(
      429,
      { error: 'rate_limited', message: 'Too many requests. Try again shortly.' },
      {
        'retry-after': '120',
      },
    );
    expect(await words()).toBe('Demasiadas solicitudes. Vuelve a intentarlo en 2 minutos.');
  });

  test('a refusal with its own code keeps the server’s words', async () => {
    setFormatLocale('es', []);
    answer(409, { error: 'no_recipients', message: 'Nobody would get the papers.' });
    expect(await words()).toBe('Nobody would get the papers.');
  });

  test('an English reader keeps the server’s words', async () => {
    answer(404, { error: 'not_found', message: 'Meeting not found' });
    expect(await words()).toBe('Meeting not found');
  });
});

/**
 * When Robis cannot be reached, or an answer comes back with no words of
 * the server's (a proxy's error page while it restarts), the screens that
 * show an error's own text showed the browser's "Failed to fetch" or
 * "Request failed with 502". Both now read as plain words in the reader's
 * language, and neither becomes a refusal, so retries and offline handling
 * see them as before.
 */
describe('an answer with no words of the server’s', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
    setFormatLocale('en', []);
  });

  async function failure(): Promise<unknown> {
    try {
      await api('/anything');
    } catch (error) {
      return error;
    }
    throw new Error('expected the call to fail');
  }

  function bare(status: number) {
    globalThis.fetch = (async () =>
      new Response('<html>Bad gateway</html>', {
        status,
        headers: { 'content-type': 'text/html' },
      })) as unknown as typeof fetch;
  }

  test('a network failure says Robis could not be reached, and is no refusal', async () => {
    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    const error = await failure();
    expect(error).toBeInstanceOf(Error);
    expect(isRefusal(error)).toBe(false);
    expect((error as Error).message).toBe(
      'Could not reach Robis. Check your connection and try again.',
    );
    expect((error as Error).cause).toBeInstanceOf(TypeError);
  });

  test('a network failure speaks Spanish', async () => {
    setFormatLocale('es', []);
    globalThis.fetch = (async () => {
      throw new TypeError('Load failed');
    }) as unknown as typeof fetch;
    expect(((await failure()) as Error).message).toBe(
      'No se pudo conectar con Robis. Revisa tu conexión e inténtalo de nuevo.',
    );
  });

  test.each([
    [502, 'Robis is not answering just now. Try again in a moment.'],
    [503, 'Robis is not answering just now. Try again in a moment.'],
    [504, 'Robis is not answering just now. Try again in a moment.'],
    [500, 'Robis could not finish that. Try again.'],
    [413, 'Robis could not finish that. Try again.'],
  ])('a bare %i says %p', async (status, words) => {
    bare(status);
    const error = (await failure()) as ApiError;
    expect(error.status).toBe(status);
    expect(error.message).toBe(words);
  });

  test('a bare 502 speaks Spanish', async () => {
    setFormatLocale('es', []);
    bare(502);
    expect(((await failure()) as Error).message).toBe(
      'Robis no responde ahora mismo. Inténtalo de nuevo en un momento.',
    );
  });
});
