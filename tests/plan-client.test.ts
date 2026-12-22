import { afterEach, describe, expect, test } from 'bun:test';
import { createPlanClient, noPlanner, parsePlan } from '@robis/api/planner';

/**
 * The API's client for the planner, against a fake service: what it sends,
 * and that nothing it gets back reaches the response unchecked.
 */

const quiet = { warn() {} } as unknown as Parameters<typeof createPlanClient>[1];
const MIA = '11111111-1111-4111-8111-111111111111';

const ANSWER = {
  app: 'calculator',
  platform: 'web',
  platform_label: 'Web app',
  features: [{ id: 'history', label: 'Saving', score: 0.1, included: false, source: 'model' }],
  questions: [{ id: 'platform', text: 'Where?', score: 0.5 }],
  tasks: [
    {
      key: 'core-ui',
      title: 'Build the calculator main screen',
      role: 'frontend',
      days: 3,
      assignee: MIA,
      waits_for: [{ key: 'mock-api', reason: 'needs-setup', because: 'needs the project set up' }],
      start: 0,
      end: 3,
      critical: true,
      extra: false,
    },
  ],
  critical_path: ['core-ui'],
  finish_day: 3,
};

const ASK = {
  description: 'A calculator',
  people: [{ id: MIA, roles: ['frontend' as const] }],
  extras: [{ title: 'Dark mode', role: 'frontend' as const }],
};

let stop: (() => void) | undefined;
afterEach(() => stop?.());

function serve(handler: (request: Request) => Response | Promise<Response>) {
  const server = Bun.serve({ port: 0, fetch: handler });
  stop = () => server.stop(true);
  return createPlanClient(
    { url: `http://localhost:${server.port}/`, token: 'secret', timeoutMs: 1000 },
    quiet,
  );
}

describe('the plan client', () => {
  test('asks /plan with the token and ids only, and shapes the answer', async () => {
    let seen: { path: string; auth: string | null; body: unknown } | undefined;
    const client = serve(async (request) => {
      seen = {
        path: new URL(request.url).pathname,
        auth: request.headers.get('authorization'),
        body: await request.json(),
      };
      return Response.json(ANSWER);
    });
    const result = await client.plan(ASK, { requestId: 'req-1' });
    expect(seen?.path).toBe('/plan');
    expect(seen?.auth).toBe('Bearer secret');
    expect(seen?.body).toEqual({
      description: 'A calculator',
      platform: null,
      answers: {},
      people: [{ id: MIA, name: 'person 1', roles: ['frontend'] }],
      extras: [{ title: 'Dark mode', role: 'frontend', days: 1 }],
    });
    expect(result).toMatchObject({
      kind: 'plan',
      plan: {
        platformLabel: 'Web app',
        criticalPath: ['core-ui'],
        tasks: [{ key: 'core-ui', assigneeId: MIA, waitsFor: [{ key: 'mock-api' }] }],
      },
    });
  });

  test('a refusal, an error, nonsense and silence each say so', async () => {
    expect(await serve(() => new Response('{}', { status: 422 })).plan(ASK)).toEqual({
      kind: 'refused',
    });
    expect(await serve(() => new Response('', { status: 500 })).plan(ASK)).toEqual({
      kind: 'unavailable',
    });
    expect(await serve(() => Response.json({ tasks: 'no' })).plan(ASK)).toEqual({
      kind: 'unavailable',
    });
    const unreachable = createPlanClient(
      { url: 'http://localhost:9', token: null, timeoutMs: 500 },
      quiet,
    );
    expect(await unreachable.plan(ASK)).toEqual({ kind: 'unavailable' });
    expect(await noPlanner.plan(ASK)).toEqual({ kind: 'unavailable' });
  });

  test('an assignee nobody asked about is dropped', () => {
    const plan = parsePlan(ANSWER, new Set());
    expect(plan?.tasks[0]?.assigneeId).toBeNull();
  });
});
