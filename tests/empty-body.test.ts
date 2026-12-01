import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import type { AddressInfo } from 'node:net';
import { closeHarness, createActor, getHarness, request, resetDatabase } from './harness.ts';

/**
 * Behind Cloudflare, a write that carries no body (signing out, say) can
 * reach the API marked as chunked and with no content type at all. Fastify
 * refused every such request as an unsupported media type, so on robis.me
 * signing out did nothing. A request with no content type is now taken when
 * its body turns out to be empty, and still refused when it carries anything.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

/** The app on a real port, once (closeHarness stops it): inject cannot send a chunked body. */
let base: string | undefined;
async function listening(): Promise<string> {
  if (base) return base;
  const { app } = await getHarness();
  await app.listen({ port: 0, host: '127.0.0.1' });
  base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  return base;
}

/** A body sent in chunks, with no content type, as Cloudflare forwards it. */
function chunked(text: string) {
  return new ReadableStream({
    start(controller) {
      if (text) controller.enqueue(new TextEncoder().encode(text));
      controller.close();
    },
  });
}

describe('a write with no content type, sent in chunks', () => {
  test('is taken when the body is empty: signing out works', async () => {
    const me = await createActor('Me');
    const response = await fetch(`${await listening()}/auth/logout`, {
      method: 'POST',
      // As the web app's fetch sends it.
      headers: { cookie: me.cookie, 'sec-fetch-site': 'same-origin' },
      body: chunked(''),
      duplex: 'half',
    } as RequestInit);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    const after = await request('/auth/me', { actor: me });
    expect(after.statusCode).toBe(401);
  });

  test('with cookies but no word of where it came from, is refused', async () => {
    const me = await createActor('Unplaced');
    const response = await fetch(`${await listening()}/auth/logout`, {
      method: 'POST',
      headers: { cookie: me.cookie },
      body: chunked(''),
      duplex: 'half',
    } as RequestInit);
    expect(response.status).toBe(415);
    expect((await request('/auth/me', { actor: me })).statusCode).toBe(200);
  });

  test('is still refused when it carries anything', async () => {
    const response = await fetch(`${await listening()}/auth/logout`, {
      method: 'POST',
      body: chunked('{"not":"typed"}'),
      duplex: 'half',
    } as RequestInit);
    expect(response.status).toBe(415);
  });
});
