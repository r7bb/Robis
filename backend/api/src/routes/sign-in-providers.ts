import {
  claimSignUp,
  confirmSessionWithProvider,
  createSignInChallenge,
  decideSignIn,
  generateSessionToken,
  hashPassword,
  hasTwoFactor,
  holdSignUp,
  IdTokenRefused,
  linkSignIn,
  noteLinkUsed,
  type ProviderIdentity,
  pendingSignUp,
  type SignInFlow,
  sameSecret,
  takeSignInFlow,
} from '@robis/auth';
import { type Database, recordAccountEvent, recordAccountEventNow, users } from '@robis/database';
import { contracts, type SignInProblem, type SignInProvider, TERMS_VERSION } from '@robis/shared';
import { eq, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { RateLimits } from '../app.ts';
import { serve } from '../contract.ts';
import type { Env } from '../env.ts';
import { ApiError } from '../errors.ts';
import { sessionToken } from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { RegistrationRefused, refuseIfKept } from '../registration.ts';
import { startSession } from '../session-cookie.ts';
import { NoVerifiedEmail, type ProviderClient } from '../sign-in/client.ts';
import {
  ACCOUNT_PAGE,
  beginFlow,
  clearFlowCookie,
  flowCookie,
  labelOf,
  providerOf,
  type SignInContext,
  sendBack,
  sendConfirmed,
  sendLinked,
  sendTo,
  setFlowCookie,
} from '../sign-in/flow.ts';
import { type ProviderConfig, redirectUriFor } from '../sign-in/providers.ts';
import { twoFactorKeyOf } from '../two-factor-key.ts';
import { invitedLately } from './signup.ts';

/**
 * Signing in with Google, GitHub or a company's own sign-in.
 *
 * The button asks for the provider's page (`start`); the provider sends
 * the browser back to `callback`, which spends the flow this browser
 * started, checks `state`, swaps the code for who the person is, and then:
 * - a provider account linked already signs in to its Robis account (the
 *   code step first, when two-factor is on);
 * - one whose checked address an account already has is sent back to
 *   sign in the usual way and link it from the account page, never linked
 *   silently: whoever controls an address at some provider must not
 *   thereby control the Robis account with that address;
 * - anyone else goes to the sign-up form, with the age and terms question,
 *   before an account is made.
 */

const PUBLIC_USER = {
  id: users.id,
  email: users.email,
  name: users.name,
  username: users.username,
};

const signUpGone = () =>
  ApiError.badRequest(
    'That sign-up took too long or was already used. Start again from the sign-in page.',
    'sign_up_gone',
  );

export async function signInProviderRoutes(
  app: FastifyInstance,
  opts: {
    db: Database;
    env: Env;
    limits: RateLimits;
    providers: readonly ProviderConfig[];
    client: ProviderClient;
    /** While sign-up is by invitation, a new person needs a workspace's invitation. */
    inviteOnly: boolean;
  },
) {
  const { db, env, limits, inviteOnly } = opts;
  const ctx: SignInContext = { db, env, providers: opts.providers, client: opts.client };
  const twoFactorKey = twoFactorKeyOf(env);
  const perCaller = (name: string) =>
    rateLimit({ name, limit: limits.authPerMinute, windowMs: 60_000 });

  async function record(request: FastifyRequest, userId: string, provider: SignInProvider) {
    try {
      await recordAccountEventNow(db, userId, 'auth.signed_in', {
        requestId: request.id,
        payload: { with: provider },
      });
    } catch (error) {
      request.log.error({ err: error }, 'account trail: sign-in not recorded');
    }
  }

  /** Who the person is, or the problem to send them back with. */
  async function identify(
    request: FastifyRequest,
    provider: ProviderConfig,
    flow: SignInFlow,
    code: string,
  ): Promise<ProviderIdentity | SignInProblem> {
    try {
      return await opts.client.identify(provider, {
        code,
        codeVerifier: flow.codeVerifier ?? '',
        nonce: flow.nonce,
        redirectUri: redirectUriFor(env.WEB_ORIGIN, provider.id),
        signInAgain: flow.purpose === 'confirm',
      });
    } catch (error) {
      if (error instanceof NoVerifiedEmail) return 'unverified_email';
      // Asked to sign in again, and the provider did not say it happened just now.
      if (error instanceof IdTokenRefused && error.problem === 'auth_time') return 'reauth_needed';
      // The name and message only: never a token or a code.
      request.log.warn(
        { errorName: (error as Error)?.name, errorMessage: (error as Error)?.message },
        'sign-in provider: answer refused',
      );
      return 'provider_failed';
    }
  }

  /** Back from the account page's "Link": only to the account that asked. */
  async function finishLink(
    request: FastifyRequest,
    reply: FastifyReply,
    flow: SignInFlow,
    identity: ProviderIdentity,
  ) {
    const me = request.user;
    if (!me || me.id !== flow.userId) {
      return sendBack(reply, env, ACCOUNT_PAGE, 'signed_out', identity.provider);
    }
    const outcome = await db.transaction(async (tx) => {
      const linked = await linkSignIn(tx, me.id, identity);
      if (linked === 'linked') {
        await recordAccountEvent(tx, me.id, 'auth.sign_in_linked', {
          requestId: request.id,
          payload: { provider: identity.provider, name: labelOf(ctx, identity.provider) },
        });
      }
      return linked;
    });
    if (outcome !== 'linked') return sendBack(reply, env, ACCOUNT_PAGE, outcome, identity.provider);
    return sendLinked(reply, env, identity.provider);
  }

  /**
   * Back from confirming it is you: only for the session that asked, and
   * only when the provider answered for the very account linked to it.
   */
  async function finishConfirm(
    request: FastifyRequest,
    reply: FastifyReply,
    flow: SignInFlow,
    identity: ProviderIdentity,
  ) {
    const me = request.user;
    const token = sessionToken(request);
    if (!me || !token || me.id !== flow.userId) {
      return sendBack(reply, env, ACCOUNT_PAGE, 'signed_out', identity.provider);
    }
    const outcome = await confirmSessionWithProvider(db, {
      userId: me.id,
      sessionToken: token,
      identity,
    });
    if (outcome !== 'confirmed') {
      return sendBack(reply, env, ACCOUNT_PAGE, outcome, identity.provider);
    }
    return sendConfirmed(reply, env, identity.provider);
  }

  /** After the provider's answer is checked: on to what the flow was for. */
  function finish(
    request: FastifyRequest,
    reply: FastifyReply,
    flow: SignInFlow,
    identity: ProviderIdentity,
  ) {
    if (flow.purpose === 'link') return finishLink(request, reply, flow, identity);
    if (flow.purpose === 'confirm') return finishConfirm(request, reply, flow, identity);
    return finishSignIn(request, reply, identity);
  }

  /** Into the account it is linked to, by way of the code step when two-factor is on. */
  async function enterLinked(
    request: FastifyRequest,
    reply: FastifyReply,
    userId: string,
    provider: SignInProvider,
  ) {
    if (await hasTwoFactor(db, userId)) {
      if (!twoFactorKey) return sendBack(reply, env, '/login', 'two_factor_unavailable');
      const { token } = await createSignInChallenge(db, userId);
      // In the fragment, which no server and no log ever sees.
      return sendTo(reply, env, `/login#two-factor=${encodeURIComponent(token)}`);
    }
    await startSession(db, env, request, reply, userId);
    await record(request, userId, provider);
    return sendTo(reply, env, '/workspaces');
  }

  async function finishSignIn(
    request: FastifyRequest,
    reply: FastifyReply,
    identity: ProviderIdentity,
  ) {
    const decision = await decideSignIn(db, identity);
    if (decision.kind === 'linked') {
      await noteLinkUsed(db, decision.linkId, identity.email);
      return enterLinked(request, reply, decision.userId, identity.provider);
    }
    if (decision.kind !== 'new') {
      return sendBack(reply, env, '/login', decision.kind, identity.provider);
    }
    if (inviteOnly && !(await invitedLately(db, identity.email))) {
      return sendBack(reply, env, '/login', 'invite_only', identity.provider);
    }
    // The cookie this answer came back with is spent: its row goes too.
    setFlowCookie(reply, env, await holdSignUp(db, identity, flowCookie(request, env)));
    return sendTo(reply, env, `/signup?with=${identity.provider}`);
  }

  serve(
    app,
    contracts['auth.providerStart'],
    { preHandler: perCaller('sign-in-provider') },
    async (request, { params }, reply) => ({
      url: await beginFlow(ctx, request, reply, providerOf(ctx, params.provider), 'sign_in', null),
    }),
  );

  serve(
    app,
    contracts['auth.providerCallback'],
    { preHandler: perCaller('sign-in-provider-answer') },
    async (request, { params, query }, reply) => {
      const browser = flowCookie(request, env);
      // Spent whatever happens next: an answer is used once.
      clearFlowCookie(reply, env);
      const flow = browser ? await takeSignInFlow(db, browser) : null;
      const provider = opts.providers.find((candidate) => candidate.id === params.provider);
      if (!flow || !provider || flow.provider !== provider.id) {
        return sendBack(reply, env, '/login', 'expired');
      }
      const page = flow.purpose === 'sign_in' ? '/login' : ACCOUNT_PAGE;
      const problem = answerProblem(query, flow);
      if (problem || !query.code) return sendBack(reply, env, page, problem ?? 'provider_failed');

      const identity = await identify(request, provider, flow, query.code);
      if (typeof identity === 'string') return sendBack(reply, env, page, identity, provider.id);
      return finish(request, reply, flow, identity);
    },
  );

  serve(app, contracts['auth.providerSignup'], {}, async (request) => {
    const browser = flowCookie(request, env);
    const waiting = browser ? await pendingSignUp(db, browser) : null;
    if (!waiting?.email) throw signUpGone();
    const provider = waiting.provider as SignInProvider;
    return { provider, label: labelOf(ctx, provider), email: waiting.email, name: waiting.name };
  });

  serve(
    app,
    contracts['auth.providerRegister'],
    { preHandler: perCaller('sign-in-provider-register') },
    async (request, { body }, reply) => {
      if (body.termsVersion !== TERMS_VERSION) {
        throw ApiError.conflict(
          'The terms changed while this page was open; reload to see them',
          'terms_changed',
        );
      }
      const browser = flowCookie(request, env);
      if (!browser) throw signUpGone();
      // A password nobody is told: the account signs in with its provider
      // until its owner sets one from a reset link.
      const passwordHash = await hashPassword(generateSessionToken());

      const outcome = await db
        .transaction(async (tx) => {
          // First, so a second send of the form waits here and finds it spent.
          // A refusal below rolls this back, and the form can be sent again.
          const identity = await claimSignUp(tx, browser);
          if (!identity) throw signUpGone();
          await refuseIfKept(tx, identity.email, body.username);
          const [user] = await tx
            .insert(users)
            .values({
              email: identity.email,
              name: body.name,
              username: body.username,
              passwordHash,
              passwordless: true,
              // The provider has checked the address; the person agreed just now.
              emailVerifiedAt: sql`now()`,
              usernameConfirmedAt: sql`now()`,
              ageConfirmedAt: sql`now()`,
              termsVersion: TERMS_VERSION,
              termsAcceptedAt: sql`now()`,
            })
            .onConflictDoNothing()
            .returning(PUBLIC_USER);
          if (!user) throw new RegistrationRefused('taken', identity.email);
          if ((await linkSignIn(tx, user.id, identity)) !== 'linked') {
            throw new RegistrationRefused('linked_elsewhere', identity.email);
          }
          await recordAccountEvent(tx, user.id, 'auth.terms_accepted', {
            payload: { termsVersion: TERMS_VERSION },
            requestId: request.id,
          });
          return { user, provider: identity.provider };
        })
        .catch((error: unknown) => {
          if (error instanceof RegistrationRefused) return error;
          throw error;
        });

      if (outcome instanceof RegistrationRefused) throw await refusal(db, outcome);
      clearFlowCookie(reply, env);
      // Checked before any session exists, as on the other sign-up.
      const answer = contracts['auth.providerRegister'].response.parse({ user: outcome.user });
      await startSession(db, env, request, reply, outcome.user.id);
      await record(request, outcome.user.id, outcome.provider);
      return answer;
    },
  );
}

/**
 * What is wrong with the provider's answer before its code is used, or
 * null: the person said no there, the provider failed, or the `state` is
 * not the one this browser was given.
 */
function answerProblem(
  query: { code?: string; state?: string; error?: string },
  flow: SignInFlow,
): SignInProblem | null {
  if (query.error) return query.error === 'access_denied' ? 'cancelled' : 'provider_failed';
  if (!sameSecret(query.state, flow.state)) return 'expired';
  return query.code ? null : 'provider_failed';
}

/** What the sign-up form is told when an account could not be made. */
async function refusal(db: Database, refused: RegistrationRefused): Promise<ApiError> {
  if (refused.reason === 'kept') {
    return ApiError.conflict(
      'That address left another Robis account this week and is kept for it for now; try again in a few days',
      'email_held',
    );
  }
  if (refused.reason === 'held') {
    return ApiError.conflict(
      'That username was let go recently, and is held for its last owner for now',
      'username_held',
    );
  }
  if (refused.reason === 'linked_elsewhere') {
    return ApiError.conflict(
      'That account is already linked to another Robis account.',
      'linked_elsewhere',
    );
  }
  const [holder] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, refused.email))
    .limit(1);
  // Said only to whoever the provider vouched for as the address's owner.
  return holder
    ? ApiError.conflict(
        'An account already uses this address. Sign in the usual way, then link this sign-in from your account page.',
        'email_taken',
      )
    : ApiError.conflict('That username is taken', 'username_taken');
}
