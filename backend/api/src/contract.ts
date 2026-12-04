import {
  type Contract,
  contracts,
  type HandlerResult,
  type InputOf,
  SANDBOX_REFUSED,
  SANDBOX_REFUSED_MESSAGE,
  SANDBOX_WRITES_PER_HOUR,
  statusesOf,
} from '@robis/shared';
import type {
  FastifyInstance,
  FastifyReply,
  FastifyRequest,
  preHandlerHookHandler,
  RouteShorthandOptions,
} from 'fastify';
import { ApiError } from './errors.ts';
import { rateGate } from './plugins/rate-limit.ts';
import { parse } from './validate.ts';

type Options = Omit<RouteShorthandOptions, 'preHandler'> & {
  preHandler?: preHandlerHookHandler | preHandlerHookHandler[];
};

type Handler<C extends Contract> = (
  request: FastifyRequest,
  input: InputOf<C>,
  reply: FastifyReply,
) => Promise<HandlerResult<C> | FastifyReply>;

/** The routes a visitor's sandbox may not use, as the contracts they are served from. */
const REFUSED_TO_SANDBOXES: ReadonlySet<Contract> = new Set(
  SANDBOX_REFUSED.map((key) => contracts[key]),
);

/** A sandbox's writes, counted per account across every route. */
const sandboxWrites = rateGate({
  name: 'sandbox-writes',
  limit: SANDBOX_WRITES_PER_HOUR,
  windowMs: 60 * 60_000,
  key: (request) => `user:${request.user?.id ?? ''}`,
});

/**
 * A visitor's sandbox: refused what it may not do, the same way everywhere,
 * and its other writes counted, so it can try anything and fill nothing.
 */
async function holdSandbox(request: FastifyRequest, reply: FastifyReply, route: Contract) {
  if (!request.user?.sandboxUntil) return;
  if (REFUSED_TO_SANDBOXES.has(route)) {
    throw new ApiError(403, 'sandbox_refused', SANDBOX_REFUSED_MESSAGE);
  }
  if (route.method !== 'GET') await sandboxWrites(request, reply);
}

/**
 * Register a route from its contract (stage 2, item 20).
 *
 * The handler gets its params, query and body already parsed (a 400 naming
 * the fields otherwise), after the route's hooks have checked who is asking.
 * What it returns goes out through the response schema: a field the
 * contract does not name is dropped rather than sent, and a shape the
 * contract does not allow is a server error, caught by the tests.
 */
export function serve<C extends Contract>(
  app: FastifyInstance,
  route: C,
  options: Options,
  handler: Handler<C>,
) {
  app.route({
    ...options,
    method: route.method,
    url: route.path,
    handler: async (request, reply) => {
      // After the route's hooks have said who is asking, before anything is read.
      await holdSandbox(request, reply, route);
      const input = {
        params: route.params ? parse(route.params, request.params) : undefined,
        query: route.query ? parse(route.query, request.query) : undefined,
        body: route.body ? parseBody(route, request.body) : undefined,
      } as InputOf<C>;
      const result = await handler(request, input, reply);
      // Answered already: by the idempotency ledger (through `shape`), or by
      // the handler's own refusal. Returning the reply counts even before the
      // response has finished, so a slow onSend hook cannot cause a second send.
      if (result === reply || reply.sent) return reply;
      const [status] = statusesOf(route);
      if (route.response === null) return reply.status(status ?? 204).send();
      return reply.status(status ?? 200).send(route.response.parse(result));
    },
  });
}

/** The body, parsed: refused with a 400, or for a lenient route, null when it does not parse. */
function parseBody(route: Contract, body: unknown): unknown {
  if (!route.body) return undefined;
  if (route.lenientBody) {
    const result = route.body.safeParse(body ?? {});
    return result.success ? result.data : null;
  }
  return parse(route.body, body ?? {});
}

/**
 * A value put through the route's response schema, for a handler that sends
 * its own reply (the idempotency ledger stores and replays what it is
 * given): what it stores is then exactly what the contract allows.
 */
export function shape<C extends Contract>(route: C, value: HandlerResult<C>): unknown {
  return route.response ? route.response.parse(value) : value;
}
