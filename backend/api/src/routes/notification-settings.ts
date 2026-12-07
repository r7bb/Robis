import {
  type Database,
  type Executor,
  previewUnsubscribe,
  redeemUnsubscribe,
  setSetting,
  settingsOf,
  users,
} from '@robis/database';
import {
  canonicalZone,
  clockOf,
  contracts,
  isPaused,
  minutesOf,
  PUSH_PAUSE_MAX_DAYS,
} from '@robis/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { RateLimits } from '../app.ts';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { currentUser, requireAuth } from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/**
 * Your notification settings (C3): by kind and channel, for you alone. They
 * live with the account, not a workspace, as the inbox does.
 */
/** The settings as the API names the channels. */
async function shown(db: Executor, userId: string) {
  const settings = await settingsOf(db, userId);
  return {
    settings: settings.map(({ kind, channels }) => ({
      kind,
      channels: { inApp: channels.in_app, email: channels.email, push: channels.push },
    })),
  };
}

/** Someone's quiet hours as the API says them, or null for none. */
async function quietHoursOf(db: Executor, userId: string) {
  const [row] = await db
    .select({ from: users.quietFrom, until: users.quietUntil, zone: users.quietZone })
    .from(users)
    .where(eq(users.id, userId));
  if (!row || row.from === null || row.until === null || !row.zone) return { quietHours: null };
  return { quietHours: { from: clockOf(row.from), until: clockOf(row.until), zone: row.zone } };
}

/** Pause changes a minute: a person tapping, not a script. */
const PUSH_PAUSE_PER_MINUTE = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

export async function notificationSettingRoutes(
  app: FastifyInstance,
  opts: { db: Database; limits: RateLimits },
) {
  const { db, limits } = opts;
  // No session on these, only the token, so they are held to the sign-in budget.
  const limited = (name: string) =>
    rateLimit({ name, limit: limits.authPerMinute, windowMs: 60_000 });
  const gone = () => ApiError.notFound('That link has been used or has expired');

  serve(
    app,
    contracts['unsubscribe.preview'],
    { preHandler: [limited('unsubscribe-preview')] },
    async (_request, { body }) => {
      const kinds = await previewUnsubscribe(db, body.token);
      if (!kinds) throw gone();
      return { kinds };
    },
  );

  serve(
    app,
    contracts['unsubscribe.confirm'],
    { preHandler: [limited('unsubscribe')] },
    async (_request, { body }) => {
      const kinds = await redeemUnsubscribe(db, body.token);
      if (!kinds) throw gone();
      return { kinds };
    },
  );

  serve(
    app,
    contracts['notificationSettings.get'],
    { preHandler: [requireAuth] },
    async (request) => shown(db, currentUser(request).id),
  );

  serve(
    app,
    contracts['notificationSettings.set'],
    { preHandler: [requireAuth] },
    async (request, { body: { kind, channel, enabled } }) => {
      const user = currentUser(request);
      await setSetting(db, user.id, kind, channel, enabled);
      return shown(db, user.id);
    },
  );

  serve(app, contracts['quietHours.get'], { preHandler: [requireAuth] }, async (request) =>
    quietHoursOf(db, currentUser(request).id),
  );

  // Quiet hours and pauses change only your own row, but a script should not spin on them.
  const pausing = rateLimit({ name: 'push-pause', limit: PUSH_PAUSE_PER_MINUTE, windowMs: 60_000 });

  serve(
    app,
    contracts['quietHours.set'],
    { preHandler: [requireAuth, pausing] },
    async (request, { body }) => {
      const userId = currentUser(request).id;
      const zone = canonicalZone(body.zone);
      if (!zone) throw ApiError.badRequest('That is not a time zone', 'invalid_zone');
      const from = minutesOf(body.from)!;
      const until = minutesOf(body.until)!;
      if (from === until) {
        throw ApiError.badRequest('Quiet hours need to start and end at different times');
      }
      await db
        .update(users)
        .set({ quietFrom: from, quietUntil: until, quietZone: zone })
        .where(eq(users.id, userId));
      return quietHoursOf(db, userId);
    },
  );

  serve(
    app,
    contracts['quietHours.clear'],
    { preHandler: [requireAuth, pausing] },
    async (request) => {
      const userId = currentUser(request).id;
      await db
        .update(users)
        .set({ quietFrom: null, quietUntil: null, quietZone: null })
        .where(eq(users.id, userId));
      return { quietHours: null };
    },
  );

  serve(app, contracts['pushPause.get'], { preHandler: [requireAuth] }, async (request) => ({
    pausedUntil: await pausedUntilOf(db, currentUser(request).id),
  }));

  serve(
    app,
    contracts['pushPause.set'],
    { preHandler: [requireAuth, pausing] },
    async (request, { body }) => {
      const until = new Date(body.until);
      const now = Date.now();
      if (until.getTime() <= now) {
        throw ApiError.badRequest('That time has already passed', 'bad_pause');
      }
      if (until.getTime() > now + PUSH_PAUSE_MAX_DAYS * DAY_MS) {
        throw ApiError.badRequest(
          `Pushes pause for ${PUSH_PAUSE_MAX_DAYS} days at most; quiet hours cover every night`,
          'bad_pause',
        );
      }
      await db
        .update(users)
        .set({ pushPausedUntil: until })
        .where(eq(users.id, currentUser(request).id));
      return { pausedUntil: until.toISOString() };
    },
  );

  serve(
    app,
    contracts['pushPause.clear'],
    { preHandler: [requireAuth, pausing] },
    async (request) => {
      await db
        .update(users)
        .set({ pushPausedUntil: null })
        .where(eq(users.id, currentUser(request).id));
      return { pausedUntil: null };
    },
  );
}

/** When this person's pushes start again, or null when they are not paused now. */
async function pausedUntilOf(db: Database, userId: string): Promise<string | null> {
  const [row] = await db
    .select({ until: users.pushPausedUntil })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const until = row?.until ?? null;
  return until && isPaused(until, new Date()) ? until.toISOString() : null;
}
