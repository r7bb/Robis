import { listSignInLinks, sessionConfirmedUntil, unlinkSignIn, waysIn } from '@robis/auth';
import { type Database, recordAccountEvent } from '@robis/database';
import { contracts, isSignInProvider } from '@robis/shared';
import type { FastifyInstance } from 'fastify';
import type { RateLimits } from '../app.ts';
import { confirmItIsYou } from '../confirm-password.ts';
import { serve } from '../contract.ts';
import type { Env } from '../env.ts';
import { ApiError } from '../errors.ts';
import { currentUser, requireAuth, sessionToken } from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { secondFactorCheck } from '../second-factor.ts';
import type { ProviderClient } from '../sign-in/client.ts';
import { beginFlow, labelOf, providerOf, type SignInContext } from '../sign-in/flow.ts';
import type { ProviderConfig } from '../sign-in/providers.ts';
import { twoFactorKeyOf } from '../two-factor-key.ts';

/**
 * Account → Sign-in methods: the password, passkeys and providers that
 * get you in, and linking or unlinking a provider.
 *
 * Linking is a new way in, so it asks for the password again (and a code
 * with two-factor on), as adding a passkey does: a session left open on
 * someone else's computer must not be able to add its own way back in.
 * Unlinking is refused while that provider is the only way in left. Each
 * is in the account's trail and mailed to its owner. Confirming signs in
 * again with a provider already linked, in place of the password, for ten
 * minutes in this session (see `provider-confirmation.ts`).
 */
export async function signInMethodRoutes(
  app: FastifyInstance,
  opts: {
    db: Database;
    env: Env;
    limits: RateLimits;
    providers: readonly ProviderConfig[];
    client: ProviderClient;
  },
) {
  const { db, env, limits } = opts;
  const ctx: SignInContext = { db, env, providers: opts.providers, client: opts.client };
  const assertSecondFactor = secondFactorCheck(app, db, twoFactorKeyOf(env));
  const perCaller = (name: string) =>
    rateLimit({ name, limit: limits.authPerMinute, windowMs: 60_000 });

  serve(app, contracts['signInMethods.list'], { preHandler: requireAuth }, async (request) => {
    const user = currentUser(request);
    const [ways, links, confirmedUntil] = await Promise.all([
      waysIn(db, user.id),
      listSignInLinks(db, user.id),
      sessionConfirmedUntil(db, sessionToken(request), user.id),
    ]);
    return {
      password: ways.password,
      passkeys: ways.passkeys,
      linked: links.flatMap((link) =>
        isSignInProvider(link.provider)
          ? [
              {
                provider: link.provider,
                label: labelOf(ctx, link.provider),
                email: link.email,
                createdAt: link.createdAt,
                lastUsedAt: link.lastUsedAt,
              },
            ]
          : [],
      ),
      offered: opts.providers.map(({ id, label }) => ({ id, label })),
      confirmedUntil,
    };
  });

  serve(
    app,
    contracts['signInMethods.confirm'],
    { preHandler: [requireAuth, perCaller('sign-in-confirm')] },
    async (request, { params }, reply) => {
      const user = currentUser(request);
      const provider = providerOf(ctx, params.provider);
      // Only a session can be confirmed: an API token has nothing to mark.
      if (!sessionToken(request)) throw ApiError.forbidden('Confirm from a signed-in browser');
      if (!(await waysIn(db, user.id)).providers.includes(provider.id)) {
        throw ApiError.notFound(`${provider.label} is not linked to this account`);
      }
      return { url: await beginFlow(ctx, request, reply, provider, 'confirm', user.id) };
    },
  );

  serve(
    app,
    contracts['signInMethods.link'],
    { preHandler: [requireAuth, perCaller('sign-in-link')] },
    async (request, { params, body }, reply) => {
      const user = currentUser(request);
      const provider = providerOf(ctx, params.provider);
      await confirmItIsYou(db, request, user.id, body.password);
      await assertSecondFactor(user.id, user.hasTwoFactor, body.code);
      if ((await waysIn(db, user.id)).providers.includes(provider.id)) {
        throw ApiError.conflict(
          `${provider.label} is linked already. Unlink it first to link another.`,
          'already_linked',
        );
      }
      return { url: await beginFlow(ctx, request, reply, provider, 'link', user.id) };
    },
  );

  serve(
    app,
    contracts['signInMethods.unlink'],
    { preHandler: [requireAuth, perCaller('sign-in-unlink')] },
    async (request, { params }) => {
      const user = currentUser(request);
      const outcome = await db.transaction(async (tx) => {
        const done = await unlinkSignIn(tx, user.id, params.provider);
        if (done === 'unlinked') {
          await recordAccountEvent(tx, user.id, 'auth.sign_in_unlinked', {
            requestId: request.id,
            payload: { provider: params.provider, name: labelOf(ctx, params.provider) },
          });
        }
        return done;
      });
      if (outcome === 'not_linked') throw ApiError.notFound('That sign-in is not linked');
      if (outcome === 'last_way_in') {
        throw ApiError.conflict(
          'This is your only way to sign in. Set a password or add a passkey first.',
          'last_way_in',
        );
      }
      return { ok: true as const };
    },
  );
}
