import type { Database } from '@robis/database';
import { AUTOMATION_HOOK_MAX_BYTES, isUuid } from '@robis/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { deliveryKey, hookRule, runHook } from '../automation/incoming.ts';
import { ApiError } from '../errors.ts';
import { networkOf } from '../plugins/client-network.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/**
 * Incoming webhooks for automation rules, at a public address with no
 * session: `POST /hooks/automations/<rule>/<token>` with a JSON body of at
 * most 64 KB. Believed only with the rule's token (see `incoming.ts`); held
 * to a pace per rule and per sender. The body is read, used and dropped:
 * it is never logged, and only what the rule did is kept in its runs. A
 * sender may name a delivery with an `Idempotency-Key` header, so a retry
 * of the same delivery is run once.
 */

/** Deliveries a rule takes a minute. */
const PER_RULE_PER_MINUTE = 60;
/** Deliveries one sender's network may make a minute, across every rule. */
const PER_NETWORK_PER_MINUTE = 300;

/** Counted per rule only for what could be a rule's id; anything else, per sender. */
function ruleOf(request: FastifyRequest): string | null {
  const ruleId = (request.params as { ruleId?: string }).ruleId;
  return ruleId && isUuid(ruleId) ? ruleId : null;
}

function jsonOf(body: unknown): unknown {
  if (typeof body !== 'string') throw ApiError.badRequest('Send a JSON body', 'bad_json');
  try {
    return JSON.parse(body);
  } catch {
    throw ApiError.badRequest('The body is not JSON', 'bad_json');
  }
}

export async function automationHookRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  // A scope of its own that keeps the body as text, read here, and caps it.
  app.register(async (hook) => {
    hook.removeContentTypeParser('application/json');
    hook.addContentTypeParser(
      'application/json',
      { parseAs: 'string', bodyLimit: AUTOMATION_HOOK_MAX_BYTES },
      (_request, body, done) => done(null, body),
    );
    hook.post(
      '/hooks/automations/:ruleId/:token',
      {
        bodyLimit: AUTOMATION_HOOK_MAX_BYTES,
        preHandler: [
          rateLimit({
            name: 'automation-hook-network',
            limit: PER_NETWORK_PER_MINUTE,
            windowMs: 60_000,
            key: (request) => networkOf(request.ip),
          }),
          rateLimit({
            name: 'automation-hook-rule',
            limit: PER_RULE_PER_MINUTE,
            windowMs: 60_000,
            key: ruleOf,
          }),
        ],
      },
      async (request, reply) => {
        const { ruleId, token } = request.params as { ruleId: string; token: string };
        const rule = await hookRule(db, ruleId, token);
        if (!rule) throw ApiError.notFound();
        const payload = jsonOf(request.body);
        const result = await runHook(
          db,
          rule,
          payload,
          deliveryKey(request.headers['idempotency-key']),
        );
        return reply.code(202).send({
          outcome: result.outcome === 'duplicate' ? 'already_run' : result.outcome,
        });
      },
    );
  });
}
