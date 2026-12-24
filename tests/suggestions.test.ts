import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { createSuggestionClient, parseSample, parseTriage } from '@robis/api/suggestions';
import { inSpan } from '@robis/telemetry';
import { traceInMemory } from '@robis/telemetry/testing';
import {
  addMember,
  breakSuggestions,
  closeHarness,
  createActor,
  createWorkspace,
  request,
  resetDatabase,
  setSuggestions,
  setTriage,
  suggestionCalls,
} from './harness.ts';

/**
 * The composer's hints (stage 3, item 27): possible duplicates and a
 * suggested priority for a draft, from one route making one call to the
 * suggestion service per settled title.
 */

beforeEach(async () => {
  await resetDatabase();
  setSuggestions([]);
  setTriage(null);
});
afterAll(closeHarness);

function suggestionsUrl(workspaceId: string, title: string) {
  return `/workspaces/${workspaceId}/issues/suggestions?title=${encodeURIComponent(title)}`;
}

describe('suggestions for a draft', () => {
  test('answers with both hints from one call to the service', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    setSuggestions([{ id: 'abc', title: 'Rate limit the auth endpoints', score: 0.64 }]);
    setTriage({ priority: 'HIGH', score: 0.62 });

    const response = await request(suggestionsUrl(workspace.id, 'Throttle the auth endpoints'), {
      actor: owner,
    });

    expect(response.statusCode).toBe(200);
    const answer: unknown = response.json();
    expect(answer).toEqual({
      similar: [{ id: 'abc', title: 'Rate limit the auth endpoints', score: 0.64 }],
      suggestion: { priority: 'HIGH', score: 0.62 },
    });
    expect(suggestionCalls).toHaveLength(1);
  });

  test('passes a refusal through, so the composer can say why there is no priority', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    setTriage({ priority: null, trainedOn: 9, needed: 40 });

    const response = await request(suggestionsUrl(workspace.id, 'anything at all'), {
      actor: owner,
    });

    expect(response.json().suggestion).toEqual({ priority: null, trainedOn: 9, needed: 40 });
  });

  test('asks only about the caller’s own workspace', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);

    await request(suggestionsUrl(workspace.id, 'anything'), { actor: owner });

    // The ML service trusts whatever workspace id it is handed, so the id
    // crossing that boundary must be the one membership was checked against.
    expect(suggestionCalls).toEqual([{ workspaceId: workspace.id, title: 'anything' }]);
  });

  test('a non-member gets not found and the service is never called', async () => {
    const owner = await createActor('Owner');
    const stranger = await createActor('Stranger');
    const workspace = await createWorkspace(owner);
    setSuggestions([{ id: 'secret', title: 'Leaked title', score: 0.9 }]);

    const response = await request(suggestionsUrl(workspace.id, 'x'), { actor: stranger });

    expect(response.statusCode).toBe(404);
    expect(response.body).not.toContain('Leaked title');
    expect(suggestionCalls).toHaveLength(0);
  });

  test('an unauthenticated caller is refused', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);

    const response = await request(suggestionsUrl(workspace.id, 'x'));

    expect(response.statusCode).toBe(401);
    expect(suggestionCalls).toHaveLength(0);
  });

  test('a guest may ask, because a guest may read issues', async () => {
    const owner = await createActor('Owner');
    const guest = await createActor('Guest');
    const workspace = await createWorkspace(owner);
    await addMember(owner, workspace.id, guest, 'GUEST');

    const response = await request(suggestionsUrl(workspace.id, 'x'), { actor: guest });

    expect(response.statusCode).toBe(200);
  });

  test('a blank or missing title is rejected rather than sent on', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);

    const blank = await request(suggestionsUrl(workspace.id, '   '), { actor: owner });
    const missing = await request(`/workspaces/${workspace.id}/issues/suggestions`, {
      actor: owner,
    });

    expect(blank.statusCode).toBe(400);
    expect(missing.statusCode).toBe(400);
    expect(suggestionCalls).toHaveLength(0);
  });

  test('a failing service degrades to no hints, not an error', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    breakSuggestions();

    const response = await request(suggestionsUrl(workspace.id, 'anything'), { actor: owner });

    expect(response.statusCode).toBe(200);
    const answer: unknown = response.json();
    expect(answer).toEqual({ similar: [], suggestion: null });
  });
});

describe('parseTriage', () => {
  test('keeps a well-formed prediction', () => {
    expect(parseTriage({ priority: 'MEDIUM', score: 0.5, trained_on: 60, needed: 40 })).toEqual({
      priority: 'MEDIUM',
      score: 0.5,
    });
  });

  test('turns a refusal into the counts the composer shows', () => {
    expect(
      parseTriage({ priority: null, score: null, reason: 'too few', trained_on: 9, needed: 40 }),
    ).toEqual({ priority: null, trainedOn: 9, needed: 40 });
  });

  test.each([
    ['an unknown priority', { priority: 'CRITICAL', score: 0.5 }],
    ['NONE, which is not a prediction', { priority: 'NONE', score: 0.5 }],
    ['a score above one', { priority: 'HIGH', score: 1.5 }],
    ['a score that is not a number', { priority: 'HIGH', score: 'high' }],
    ['a refusal with no counts', { priority: null }],
    ['nothing at all', null],
  ])('rejects %s', (_label, payload) => {
    expect(parseTriage(payload)).toBeNull();
  });
});

describe('the real suggestion client', () => {
  // A stand-in ML service on a random local port, so the HTTP path itself
  // (auth header, endpoint, parsing, failure handling) is exercised rather
  // than replaced by a stub.
  let answer: { status: number; body: unknown } = { status: 200, body: {} };
  const seen: { path: string; auth: string | null }[] = [];
  let lastRequestId: string | null = null;
  let lastTraceparent: string | null = null;
  const server = Bun.serve({
    port: 0,
    fetch(req) {
      seen.push({ path: new URL(req.url).pathname, auth: req.headers.get('authorization') });
      lastRequestId = req.headers.get('x-request-id');
      lastTraceparent = req.headers.get('traceparent');
      return new Response(JSON.stringify(answer.body), { status: answer.status });
    },
  });
  afterAll(() => server.stop(true));

  const quiet = { warn() {} } as unknown as Parameters<typeof createSuggestionClient>[1];
  const client = createSuggestionClient(
    { url: `http://localhost:${server.port}`, token: 'secret', timeoutMs: 1000 },
    quiet,
  );

  test('asks the combined endpoint once, with the token, and parses both halves', async () => {
    answer = {
      status: 200,
      body: {
        similar: [{ id: 'i1', title: 'Login loops', score: 0.7 }],
        corpus_size: 10,
        triage: { priority: 'URGENT', score: 0.7, trained_on: 50, needed: 40 },
        model_age_seconds: 3,
      },
    };
    const before = seen.length;

    const result = await client.suggest('ws-1', 'Everything is down');

    expect(result).toEqual({
      similar: [{ id: 'i1', title: 'Login loops', score: 0.7 }],
      triage: { priority: 'URGENT', score: 0.7 },
    });
    expect(seen.slice(before)).toEqual([
      { path: '/workspaces/ws-1/suggestions', auth: 'Bearer secret' },
    ]);
  });

  test('passes a refusal through with its counts', async () => {
    answer = {
      status: 200,
      body: { similar: [], triage: { priority: null, score: null, trained_on: 3, needed: 40 } },
    };

    expect((await client.suggest('ws-1', 'x')).triage).toEqual({
      priority: null,
      trainedOn: 3,
      needed: 40,
    });
  });

  test('an error from the service becomes no hints', async () => {
    answer = { status: 500, body: { detail: 'boom' } };

    expect(await client.suggest('ws-1', 'x')).toEqual({ similar: [], triage: null });
  });

  test('forwards the request id, so one trace spans the API and the model', async () => {
    answer = { status: 200, body: { similar: [], triage: null } };

    await client.suggest('ws-1', 'x', null, { requestId: 'trace-abc-12345' });

    expect(lastRequestId).toBe('trace-abc-12345');
  });

  test('sends the trace it is asked within, for the model to continue (A5)', async () => {
    answer = { status: 200, body: { similar: [], triage: null } };
    const tracing = traceInMemory();
    try {
      let traceId = '';
      await inSpan('a request', {}, async (span) => {
        traceId = span.spanContext().traceId;
        await client.suggest('ws-1', 'x');
      });
      expect(lastTraceparent).toMatch(new RegExp(`^00-${traceId}-[0-9a-f]{16}-01$`));
    } finally {
      await tracing.stop();
    }
  });

  test('a malformed half becomes no hint, and leaves the other half', async () => {
    answer = {
      status: 200,
      body: {
        similar: [{ id: 'i1', title: 'Kept', score: 0.9 }],
        triage: { priority: 'SOMEDAY', score: 3 },
      },
    };

    expect(await client.suggest('ws-1', 'x')).toEqual({
      similar: [{ id: 'i1', title: 'Kept', score: 0.9 }],
      triage: null,
    });
  });
});

describe('a search over the public sample, as the service answers it', () => {
  const corpus = [
    { id: 's1', title: 'Rate limit the auth endpoints' },
    { id: 's2', title: 'Dark mode' },
    { id: 's3', title: 'Billing settings page' },
    { id: 's4', title: 'Session cleanup job' },
  ];
  const answer = (similar: unknown[], extra: Record<string, unknown> = {}) => ({
    similar,
    threshold: 0.55,
    model: 'minilm',
    corpus_size: 4,
    ...extra,
  });

  test('keeps the sample’s own issues over the threshold, three at most', () => {
    const rows = corpus.map((issue, n) => ({ ...issue, score: 0.9 - n * 0.05 }));
    const parsed = parseSample(answer(rows), corpus);
    expect(parsed?.model).toBe('embeddings');
    expect(parsed?.threshold).toBe(0.55);
    expect(parsed?.sampleSize).toBe(4);
    expect(parsed?.similar.map((row) => row.id)).toEqual(['s1', 's2', 's3']);
  });

  test('drops what is not in the sample, under the bar, or not a score', () => {
    const parsed = parseSample(
      answer([
        { id: 'other', title: 'Not ours', score: 0.9 },
        { id: 's1', title: 'A different title', score: 0.9 },
        { id: 's2', title: 'Dark mode', score: 0.5 },
        { id: 's3', title: 'Billing settings page', score: 1.5 },
        { id: 's4', title: 'Session cleanup job', score: 0.7 },
      ]),
      corpus,
    );
    expect(parsed?.similar).toEqual([{ id: 's4', title: 'Session cleanup job', score: 0.7 }]);
  });

  test('an answer without a threshold, a known model or a count is no answer', () => {
    expect(parseSample(answer([], { threshold: 'high' }), corpus)).toBeNull();
    expect(parseSample(answer([], { model: 'gpt' }), corpus)).toBeNull();
    expect(parseSample(answer([], { corpus_size: -1 }), corpus)).toBeNull();
    expect(parseSample(answer([], { similar: 'none' }), corpus)).toBeNull();
    expect(parseSample(null, corpus)).toBeNull();
  });
});
