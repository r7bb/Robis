import {
  type Database,
  type Executor,
  previewUnsubscribe,
  redeemUnsubscribe,
  setSetting,
  settingsOf,
  users,
} from '@robis/database';
import { canonicalZone, clockOf, contracts, minutesOf } from '@robis/shared';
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

  serve(
    app,
    contracts['quietHours.set'],
    { preHandler: [requireAuth] },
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

  serve(app, contracts['quietHours.clear'], { preHandler: [requireAuth] }, async (request) => {
    const userId = currentUser(request).id;
    await db
      .update(users)
      .set({ quietFrom: null, quietUntil: null, quietZone: null })
      .where(eq(users.id, userId));
    return { quietHours: null };
  });
}
