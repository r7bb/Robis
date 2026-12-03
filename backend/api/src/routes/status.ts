import {
  beatDays,
  type Database,
  firstBeat,
  latestBeats,
  STATUS_COMPONENTS,
  type StatusComponent,
} from '@robis/database';
import { type ComponentStatus, contracts, STATUS_WINDOW_DAYS, statusOf } from '@robis/shared';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/** How long one answer is shared: the page is read far more often than it changes. */
const FRESH_MS = 30_000;
/** Status reads one visitor may make in a minute. */
const READS_PER_MINUTE = 60;
const DAY_MS = 24 * 60 * 60 * 1000;

type Answer = { checkedAt: string; components: ComponentStatus<StatusComponent>[] };

/**
 * The public status page's numbers: open to anyone, signed in or not. Each
 * service's beats (see @robis/database status.ts) become its state now and
 * its uptime per day. One answer is shared for half a minute, so a crowd
 * reading the page asks the database once.
 */
export async function statusRoutes(app: FastifyInstance, { db }: { db: Database }) {
  const limit = rateLimit({ name: 'status', limit: READS_PER_MINUTE, windowMs: 60_000 });
  let cached: { at: number; answer: Promise<Answer> } | null = null;

  async function work(now: number): Promise<Answer> {
    const since = new Date(now - (STATUS_WINDOW_DAYS + 1) * DAY_MS);
    const [days, latest, first] = await Promise.all([
      beatDays(db, since),
      latestBeats(db),
      firstBeat(db),
    ]);
    return {
      checkedAt: new Date(now).toISOString(),
      components: statusOf({ components: STATUS_COMPONENTS, days, latest, since: first, now }),
    };
  }

  serve(app, contracts['status.get'], { preHandler: [limit] }, async (_request, _input, reply) => {
    const now = Date.now();
    if (!cached || now - cached.at > FRESH_MS) {
      const answer = work(now);
      cached = { at: now, answer };
      // A failed read is not kept: the next visitor asks again.
      answer.catch(() => {
        if (cached?.answer === answer) cached = null;
      });
    }
    reply.header('cache-control', 'public, max-age=30');
    return cached.answer;
  });
}
