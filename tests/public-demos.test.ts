import { afterAll, afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { buildApp } from '@robis/api/app';
import { loadEnv } from '@robis/api/env';
import { type PlanDraft, PUBLIC_SAMPLE_ISSUES } from '@robis/shared';
import {
  closeHarness,
  getHarness,
  holdSample,
  planCalls,
  recordQueries,
  request,
  resetDatabase,
  sampleCalls,
  setPlan,
  setSample,
  TEST_URL,
} from './harness.ts';

/**
 * The landing page's two public demos: the duplicate finder over a fixed
 * sample, and the project planner from a short description. Anonymous, so
 * what matters is what they refuse, how fast a visitor may ask, that they
 * reach no workspace and write nothing, and that a model that is down or
 * slow becomes a plain 503 rather than an error page. The visitor's words
 * must never reach a log line.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const PLAN: PlanDraft = {
  app: 'recipe sharing',
  platform: 'web',
  platformLabel: 'Web app',
  features: [
    { id: 'accounts', label: 'Accounts and sign-in', score: 0.99, included: true, source: 'model' },
  ],
  questions: [{ id: 'payments', text: 'Will people pay in the app?', score: 0.45 }],
  tasks: [
    {
      key: 'design-screens',
      title: 'Design the recipe sharing screens',
      role: 'design',
      days: 1.5,
      assigneeId: null,
      waitsFor: [],
      start: 0,
      end: 1.5,
      critical: true,
      extra: false,
    },
    {
      key: 'core-ui',
      title: 'Build the recipe sharing main screen',
      role: 'frontend',
      days: 3,
      assigneeId: null,
      waitsFor: [{ key: 'design-screens', reason: 'needs-design', because: 'builds the designs' }],
      start: 1.5,
      end: 4.5,
      critical: true,
      extra: false,
    },
  ],
  criticalPath: ['design-screens', 'core-ui'],
  finishDay: 4.5,
};

const MATCH = { id: 'sample-16', title: 'Rate limit the auth endpoints', score: 0.69 };

describe('the public duplicate finder', () => {
  test('answers a visitor with no session, from the fixed sample only', async () => {
    setSample({ similar: [MATCH], threshold: 0.55, model: 'embeddings', sampleSize: 19 });
    const response = await request('/public/similar', {
      method: 'POST',
      payload: { title: '  Throttle the auth endpoints  ' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json<unknown>()).toEqual({
      similar: [MATCH],
      threshold: 0.55,
      model: 'embeddings',
      sampleSize: 19,
    });
    expect(response.headers['cache-control']).toBe('no-store');
    expect(sampleCalls).toHaveLength(1);
    expect(sampleCalls[0]?.title).toBe('Throttle the auth endpoints');
    // Ids and titles of the public sample, nothing else.
    expect(sampleCalls[0]?.corpus).toEqual(
      PUBLIC_SAMPLE_ISSUES.map(({ id, title }) => ({ id, title })),
    );
  });

  test('refuses anything but one short line of text, without asking the model', async () => {
    setSample({ similar: [], threshold: 0.4, model: 'words', sampleSize: 19 });
    for (const payload of [
      {},
      { title: '' },
      { title: '    ' },
      { title: 'x'.repeat(141) },
      { title: 'two\nlines' },
      { title: 42 },
      { title: 'fine', workspaceId: '11111111-1111-4111-8111-111111111111' },
    ]) {
      const response = await request('/public/similar', { method: 'POST', payload });
      expect(response.statusCode).toBe(400);
      expect(response.json().error).toBe('validation_failed');
    }
    expect(sampleCalls).toHaveLength(0);
    const longest = await request('/public/similar', {
      method: 'POST',
      payload: { title: 'x'.repeat(140) },
    });
    expect(longest.statusCode).toBe(200);
  });

  test('a body far larger than any title is refused before it is read', async () => {
    const asked = sampleCalls.length;
    const response = await request('/public/similar', {
      method: 'POST',
      payload: { title: 'x'.repeat(8000) },
    });
    expect(response.statusCode).toBe(413);
    expect(sampleCalls).toHaveLength(asked);
  });

  test('only a couple of searches run at once; one more is told to come back', async () => {
    setSample({ similar: [], threshold: 0.4, model: 'words', sampleSize: 19 });
    let release = () => {};
    holdSample(new Promise<void>((resolve) => (release = resolve)));
    try {
      const ask = () => request('/public/similar', { method: 'POST', payload: { title: 'Login' } });
      const running = [ask(), ask()];
      await Bun.sleep(50);
      const turnedAway = await ask();
      expect(turnedAway.statusCode).toBe(503);
      expect(turnedAway.json().error).toBe('model_resting');
      release();
      for (const response of await Promise.all(running)) expect(response.statusCode).toBe(200);
      const after = await ask();
      expect(after.statusCode).toBe(200);
    } finally {
      holdSample(null);
      release();
    }
  });

  test('a model that is down or slow says it is resting', async () => {
    setSample(null);
    const response = await request('/public/similar', {
      method: 'POST',
      payload: { title: 'Dark theme' },
    });
    expect(response.statusCode).toBe(503);
    expect(response.json<unknown>()).toEqual({
      error: 'model_resting',
      message: 'The model is resting. Try the sandbox instead.',
    });
  });

  test('a visitor may ask ten times a minute, then waits', async () => {
    setSample({ similar: [], threshold: 0.4, model: 'words', sampleSize: 19 });
    const statuses: number[] = [];
    for (let n = 0; n < 11; n += 1) {
      const response = await request('/public/similar', {
        method: 'POST',
        payload: { title: `Try ${n}` },
      });
      statuses.push(response.statusCode);
    }
    expect(statuses.slice(0, 10).every((status) => status === 200)).toBe(true);
    expect(statuses[10]).toBe(429);
    expect(sampleCalls).toHaveLength(10);
  });

  test('another site cannot ask on a visitor’s behalf', async () => {
    setSample({ similar: [], threshold: 0.4, model: 'words', sampleSize: 19 });
    const response = await request('/public/similar', {
      method: 'POST',
      payload: { title: 'Dark theme' },
      headers: { origin: 'https://elsewhere.example' },
    });
    expect(response.statusCode).toBe(403);
    expect(sampleCalls).toHaveLength(0);
  });
});

describe('the public planner', () => {
  test('drafts from a description alone, with nobody assigned and nothing kept', async () => {
    setPlan({ kind: 'plan', plan: PLAN });
    const stop = recordQueries();
    const response = await request('/public/plan', {
      method: 'POST',
      payload: { description: ' A recipe sharing site\nwith search ' },
    });
    const statements = stop();

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.criticalPath).toEqual(['design-screens', 'core-ui']);
    expect(body.questions).toEqual(PLAN.questions);
    expect(body.tasks[1]).toEqual({
      key: 'core-ui',
      title: 'Build the recipe sharing main screen',
      role: 'frontend',
      days: 3,
      waitsFor: [{ key: 'design-screens', reason: 'needs-design', because: 'builds the designs' }],
      start: 1.5,
      end: 4.5,
      critical: true,
    });
    expect(planCalls).toEqual([
      {
        description: 'A recipe sharing site\nwith search',
        platform: null,
        answers: {},
        people: [],
        extras: [],
      },
    ]);
    // Nothing is read from or written to any table.
    expect(statements).toEqual([]);
  });

  test('refuses a description that is too long, and says when the planner is resting', async () => {
    setPlan({ kind: 'plan', plan: PLAN });
    const long = await request('/public/plan', {
      method: 'POST',
      payload: { description: 'a'.repeat(601) },
    });
    expect(long.statusCode).toBe(400);
    const extra = await request('/public/plan', {
      method: 'POST',
      payload: { description: 'A shop', people: [{ userId: 'x', roles: ['backend'] }] },
    });
    expect(extra.statusCode).toBe(400);
    expect(planCalls).toHaveLength(0);

    setPlan({ kind: 'unavailable' });
    const down = await request('/public/plan', {
      method: 'POST',
      payload: { description: 'A shop' },
    });
    expect(down.statusCode).toBe(503);
    expect(down.json().error).toBe('model_resting');

    setPlan({ kind: 'refused' });
    const refused = await request('/public/plan', {
      method: 'POST',
      payload: { description: 'A shop' },
    });
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe('plan_refused');
  });

  test('a visitor may plan five times a minute', async () => {
    setPlan({ kind: 'plan', plan: PLAN });
    const statuses: number[] = [];
    for (let n = 0; n < 6; n += 1) {
      const response = await request('/public/plan', {
        method: 'POST',
        payload: { description: `A shop, take ${n}` },
      });
      statuses.push(response.statusCode);
    }
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
  });
});

/**
 * The real clients, against a stand-in ML service on a local port, with the
 * app's log lines captured: what reaches the service, and that the
 * visitor's words appear in no log line whether it answers, fails or stalls.
 */
/** Room for a test that starts the app and waits on a slow service. */
const SLOW_TEST_MS = 20_000;

describe('through the real clients', () => {
  const SECRET_TITLE = 'Zebra crossing quokka title';
  const SECRET_PLAN = 'Quokka marmalade planner words';

  type Seen = { path: string; auth: string | null; body: Record<string, unknown> };
  let mode: 'ok' | 'error' | 'slow' = 'ok';
  let seen: Seen[] = [];
  let server: ReturnType<typeof Bun.serve> | undefined;

  afterEach(() => {
    server?.stop(true);
    server = undefined;
  });

  async function appWithService() {
    seen = [];
    server = Bun.serve({
      port: 0,
      async fetch(incoming) {
        const body = (await incoming.json()) as Record<string, unknown>;
        seen.push({
          path: new URL(incoming.url).pathname,
          auth: incoming.headers.get('authorization'),
          body,
        });
        if (mode === 'error') return new Response('broken', { status: 500 });
        if (mode === 'slow') await Bun.sleep(1500);
        if (new URL(incoming.url).pathname === '/sample/similar') {
          return Response.json({
            similar: [
              { id: 'sample-16', title: 'Rate limit the auth endpoints', score: 0.6389 },
              // Not in the sample: dropped, whatever the service says.
              { id: 'elsewhere', title: 'Someone else’s issue', score: 0.9 },
              // Under the threshold the service reported: dropped.
              { id: 'sample-15', title: 'Dark mode', score: 0.3 },
            ],
            corpus_size: 19,
            threshold: 0.4,
            model: 'tfidf',
          });
        }
        return Response.json({
          app: 'quokka',
          platform: 'web',
          platform_label: 'Web app',
          features: [],
          questions: [],
          tasks: [],
          critical_path: [],
          finish_day: 0,
        });
      },
    });
    const { db } = await getHarness();
    const env = loadEnv({
      DATABASE_URL: TEST_URL,
      NODE_ENV: 'test',
      WEB_ORIGIN: 'http://localhost:3000',
      ML_SERVICE_URL: `http://localhost:${server.port}`,
      ML_SERVICE_TOKEN: 'service-secret',
      ML_PLAN_TIMEOUT_MS: '500',
    } as NodeJS.ProcessEnv);
    const lines: string[] = [];
    const app = buildApp({ db, env, logger: { stream: { write: (line) => lines.push(line) } } });
    await app.ready();
    return { app, lines };
  }

  async function both(app: Awaited<ReturnType<typeof appWithService>>['app']) {
    const similar = await app.inject({
      method: 'POST',
      url: '/public/similar',
      payload: { title: SECRET_TITLE },
    });
    const plan = await app.inject({
      method: 'POST',
      url: '/public/plan',
      payload: { description: SECRET_PLAN },
    });
    return { similar, plan };
  }

  test('send the sample with the token, keep only matches from it, and log no words', async () => {
    mode = 'ok';
    const { app, lines } = await appWithService();
    const { similar, plan } = await both(app);
    await app.close();

    expect(similar.statusCode).toBe(200);
    expect(similar.json<unknown>()).toEqual({
      similar: [{ id: 'sample-16', title: 'Rate limit the auth endpoints', score: 0.6389 }],
      threshold: 0.4,
      model: 'words',
      sampleSize: 19,
    });
    expect(plan.statusCode).toBe(200);
    expect(seen.map((s) => s.path)).toEqual(['/sample/similar', '/plan']);
    expect(seen.every((s) => s.auth === 'Bearer service-secret')).toBe(true);
    expect(seen[0]?.body).toEqual({
      title: SECRET_TITLE,
      corpus: PUBLIC_SAMPLE_ISSUES.map(({ id, title }) => ({ id, title })),
    });
    expect(lines.join('\n')).not.toContain('Quokka');
    expect(lines.join('\n')).not.toContain('Zebra');
  });

  for (const failing of ['error', 'slow'] as const) {
    test(
      `a service that is ${failing === 'error' ? 'broken' : 'slow'} becomes a 503, and still no words are logged`,
      async () => {
        mode = failing;
        const { app, lines } = await appWithService();
        const { similar, plan } = await both(app);
        await app.close();

        expect(similar.statusCode).toBe(failing === 'error' ? 503 : 200);
        expect(plan.statusCode).toBe(503);
        expect(plan.json().error).toBe('model_resting');
        expect(lines.length).toBeGreaterThan(0);
        expect(lines.join('\n')).not.toContain('Quokka');
        expect(lines.join('\n')).not.toContain('Zebra');
        // Starting the app takes over three seconds on CI, and the slow service holds a
        // second and a half on top: past the usual five, so it gets room of its own.
      },
      SLOW_TEST_MS,
    );
  }
});
