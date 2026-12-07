import { type Database, users } from '@robis/database';
import { contracts, liveStatus, STATUS_UNTIL_MAX_DAYS } from '@robis/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { currentUser, requireAuth } from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/** Status changes a minute: a person setting theirs, not a script. */
const STATUS_PER_MINUTE = 20;

const DAY_MS = 24 * 60 * 60 * 1000;

/** An emoji, a flag (two regional letters) or a keycap; never plain words. */
const EMOJI = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[#*0-9]\uFE0F?\u20E3)/u;
const GRAPHEMES = new Intl.Segmenter('en', { granularity: 'grapheme' });

/**
 * Exactly one emoji as a person sees it: a skin tone, a family joined by
 * zero-width joiners or a flag is one, but an emoji with words after it is not.
 */
function isOneEmoji(value: string): boolean {
  const parts = [...GRAPHEMES.segment(value)];
  return parts.length === 1 && EMOJI.test(parts[0]!.segment);
}

/** Why a status cannot be set as asked, or null when it can. */
function refusal(body: { emoji: string; text: string; until: string | null }, now: Date) {
  if (!body.emoji && !body.text) return 'A status needs an emoji or a few words';
  if (body.emoji && !isOneEmoji(body.emoji)) return 'Choose one emoji';
  if (body.until === null) return null;
  const until = new Date(body.until).getTime();
  if (until <= now.getTime()) return 'That time has already passed';
  if (until > now.getTime() + STATUS_UNTIL_MAX_DAYS * DAY_MS) {
    return `A status can clear at most ${STATUS_UNTIL_MAX_DAYS} days ahead`;
  }
  return null;
}

/**
 * A person's status, set and cleared by them alone. Teammates read it in
 * the member list and on profiles; a status past its time reads as none.
 */
export async function userStatusRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({ name: 'user-status', limit: STATUS_PER_MINUTE, windowMs: 60_000 });

  serve(
    app,
    contracts['auth.setStatus'],
    { preHandler: [requireAuth, limited] },
    async (request, { body }) => {
      const user = currentUser(request);
      const now = new Date();
      const refused = refusal(body, now);
      if (refused) throw ApiError.badRequest(refused, 'bad_status');
      const stored = {
        statusEmoji: body.emoji || null,
        statusText: body.text || null,
        statusUntil: body.until ? new Date(body.until) : null,
      };
      await db
        .update(users)
        .set({ ...stored, updatedAt: now })
        .where(eq(users.id, user.id));
      return { status: liveStatus(stored, now) };
    },
  );

  serve(
    app,
    contracts['auth.clearStatus'],
    { preHandler: [requireAuth, limited] },
    async (request) => {
      const user = currentUser(request);
      await db
        .update(users)
        .set({ statusEmoji: null, statusText: null, statusUntil: null, updatedAt: new Date() })
        .where(eq(users.id, user.id));
      return { status: null };
    },
  );
}
