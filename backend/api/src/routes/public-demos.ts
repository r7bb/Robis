import { contracts, type PlanDraft, PUBLIC_SAMPLE_ISSUES, type PublicPlan } from '@robis/shared';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import type { PlanClient } from '../planner.ts';
import { networkOf } from '../plugins/client-network.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import type { SuggestionClient } from '../suggestions.ts';

/** Searches one network may run in a minute: a visitor presses a button, not every key. */
const SEARCHES_PER_MINUTE = 10;
/** Plans one network may ask for in a minute: each one runs the planner. */
const PLANS_PER_MINUTE = 5;
/** Across every visitor, so a few networks cannot keep the ML service busy. */
const ALL_SEARCHES_PER_MINUTE = 300;
const ALL_PLANS_PER_MINUTE = 60;
const MINUTE_MS = 60_000;

/** The sample as the service is sent it: ids and titles, nothing else. */
const SAMPLE = PUBLIC_SAMPLE_ISSUES.map(({ id, title }) => ({ id, title }));

function resting() {
  return new ApiError(503, 'model_resting', 'The model is resting. Try the sandbox instead.');
}

/** Per network, as the sandbox counts visitors, and across everyone. */
function limits(name: string, perNetwork: number, overall: number) {
  return [
    rateLimit({
      name,
      limit: perNetwork,
      windowMs: MINUTE_MS,
      key: (request) => `network:${networkOf(request.ip)}`,
    }),
    rateLimit({ name: `${name}-all`, limit: overall, windowMs: MINUTE_MS, key: () => 'all' }),
  ];
}

/** An answer about what was typed this moment: never kept by a cache on the way. */
function uncached(reply: FastifyReply) {
  reply.header('cache-control', 'no-store');
}

/** The draft without who does what: a visitor's plan has nobody on it. */
function publicPlan(plan: PlanDraft): PublicPlan {
  return {
    ...plan,
    tasks: plan.tasks.map(({ assigneeId: _assignee, extra: _extra, ...task }) => task),
  };
}

/**
 * The landing page's two demos, open to anyone: the duplicate finder over
 * a fixed sample of made-up issues, and the planner from a short
 * description. No session is needed; neither
 * reads a workspace or writes anything, and the visitor's words go only to
 * the ML service, never to a log line (the clients log a status, not a
 * body). A service that is off, down or slow is a 503 the page turns into
 * "try the sandbox".
 */
export async function publicDemoRoutes(
  app: FastifyInstance,
  opts: { suggestions: SuggestionClient; planner: PlanClient },
) {
  const { suggestions, planner } = opts;

  serve(
    app,
    contracts['public.similar'],
    { preHandler: limits('public-similar', SEARCHES_PER_MINUTE, ALL_SEARCHES_PER_MINUTE) },
    async (request, { body }, reply) => {
      uncached(reply);
      const found = await suggestions.sample(body.title, SAMPLE, { requestId: request.id });
      if (!found) throw resting();
      return found;
    },
  );

  serve(
    app,
    contracts['public.plan'],
    { preHandler: limits('public-plan', PLANS_PER_MINUTE, ALL_PLANS_PER_MINUTE) },
    async (request, { body }, reply) => {
      uncached(reply);
      const result = await planner.plan(
        { description: body.description, platform: null, answers: {}, people: [], extras: [] },
        { requestId: request.id },
      );
      if (result.kind === 'refused') {
        throw ApiError.badRequest('The planner could not read that description', 'plan_refused');
      }
      if (result.kind === 'unavailable') throw resting();
      return publicPlan(result.plan);
    },
  );
}
