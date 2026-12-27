import { type Database, recordMailStop } from '@robis/database';
import type { FastifyInstance } from 'fastify';
import { ApiError } from '../errors.ts';
import {
  bearerTokenMatches,
  MAIL_EVENTS_MAX,
  MAIL_EVENTS_MAX_BYTES,
  parseMailEvents,
} from '../mail-events/events.ts';
import { networkOf } from '../plugins/client-network.ts';
import { rateGate } from '../plugins/rate-limit.ts';

/**
 * Bounces and complaints: `POST /mail/events`, where the mail provider's
 * transactional webhook (Brevo's) reports what happened to mail Robis sent,
 * with `Authorization: Bearer <MAIL_EVENTS_TOKEN>`. No session. Not served
 * (404) unless the token is set; a missing or wrong token is a bare 401.
 *
 * A hard bounce, an invalid address, a block or a spam complaint stops mail
 * to that address, kept only as a keyed fingerprint (`mail-suppressions.ts`
 * in the database package); every other event is taken and ignored. The
 * body is read, used and dropped: never logged, never stored. The same
 * event twice changes nothing, so the provider may retry freely.
 */

/** Requests one network may make a minute. The provider batches; this is far above its pace. */
const PER_NETWORK_PER_MINUTE = 120;

export async function mailEventRoutes(app: FastifyInstance, opts: { db: Database; token: string }) {
  const { db, token } = opts;
  // Off: not served at all, so the address answers 404 like any other.
  if (!token) return;

  app.post(
    '/mail/events',
    {
      bodyLimit: MAIL_EVENTS_MAX_BYTES,
      // Both before the body is read: a caller without the token never has
      // a byte of it parsed. The token first, so a stranger's requests are
      // refused without counting against the limit, and cannot use it up
      // to have the provider's real reports turned away.
      onRequest: [
        async (request) => {
          if (!bearerTokenMatches(request.headers.authorization, token)) {
            throw ApiError.unauthorized('Unauthorized');
          }
        },
        rateGate({
          name: 'mail-events-network',
          limit: PER_NETWORK_PER_MINUTE,
          windowMs: 60_000,
          key: (request) => networkOf(request.ip),
        }),
      ],
    },
    async (request, reply) => {
      const parsed = parseMailEvents(request.body);
      if (!parsed) {
        throw ApiError.badRequest(
          `Send one event or an array of at most ${MAIL_EVENTS_MAX}`,
          'bad_events',
        );
      }

      let stopped = 0;
      for (const event of parsed.events) {
        if (!event.reason) continue;
        await recordMailStop(db, event.email, event.reason, event.at);
        stopped += 1;
      }
      return reply.code(200).send({
        received: parsed.events.length + parsed.unreadable,
        stopped,
        ignored: parsed.events.length - stopped + parsed.unreadable,
      });
    },
  );
}
