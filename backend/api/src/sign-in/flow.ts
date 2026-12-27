import {
  dropSignInFlow,
  type FlowPurpose,
  newPkce,
  randomUrlToken,
  SIGN_IN_FLOW_TTL_MS,
  signInFlowCookieName,
  startSignInFlow,
  waitingSignInFlows,
} from '@robis/auth';
import type { Database } from '@robis/database';
import type { SignInProblem, SignInProvider } from '@robis/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Env } from '../env.ts';
import { ApiError } from '../errors.ts';
import { sessionCookieOptions } from '../session-cookie.ts';
import type { ProviderClient } from './client.ts';
import { type ProviderConfig, redirectUriFor } from './providers.ts';

/** Sign-ins with a provider waiting at once, from everyone, before asking waits a moment. */
const MAX_WAITING = 10_000;

/** Where a link from the account page comes back to. */
export const ACCOUNT_PAGE = '/account';
const ACCOUNT_SECTION = '#sign-in-methods';

/** The words for each provider when it is no longer configured, for a link made before. */
const FALLBACK_LABELS: Record<SignInProvider, string> = {
  google: 'Google',
  github: 'GitHub',
  oidc: 'company sign-in',
};

export type SignInContext = {
  db: Database;
  env: Env;
  providers: readonly ProviderConfig[];
  client: ProviderClient;
};

/** A configured provider, or a 404 for one this server does not offer. */
export function providerOf(ctx: SignInContext, id: SignInProvider): ProviderConfig {
  const provider = ctx.providers.find((candidate) => candidate.id === id);
  if (!provider) throw ApiError.notFound('That way of signing in is not turned on here');
  return provider;
}

/** What a provider's button and messages call it. */
export function labelOf(ctx: SignInContext, id: SignInProvider): string {
  return ctx.providers.find((candidate) => candidate.id === id)?.label ?? FALLBACK_LABELS[id];
}

export function flowCookie(request: FastifyRequest, env: Env): string | undefined {
  return request.cookies[signInFlowCookieName(env.NODE_ENV)];
}

export function setFlowCookie(reply: FastifyReply, env: Env, browser: string) {
  reply.setCookie(signInFlowCookieName(env.NODE_ENV), browser, {
    ...sessionCookieOptions(env),
    expires: new Date(Date.now() + SIGN_IN_FLOW_TTL_MS),
  });
}

export function clearFlowCookie(reply: FastifyReply, env: Env) {
  reply.clearCookie(signInFlowCookieName(env.NODE_ENV), sessionCookieOptions(env));
}

/**
 * Start a sign-in or a link: ask the provider where to send the browser
 * first (so a provider that cannot be reached leaves nothing behind), keep
 * the verifier, `state` and `nonce`, and hand this browser the cookie
 * that finds them again. Confirming it is you makes the provider ask the
 * person to sign in again, whatever session it remembers.
 */
export async function beginFlow(
  ctx: SignInContext,
  request: FastifyRequest,
  reply: FastifyReply,
  provider: ProviderConfig,
  purpose: Exclude<FlowPurpose, 'sign_up'>,
  userId: string | null,
): Promise<string> {
  const earlier = flowCookie(request, ctx.env);
  if (earlier) await dropSignInFlow(ctx.db, earlier);
  if ((await waitingSignInFlows(ctx.db)) >= MAX_WAITING) {
    throw new ApiError(503, 'busy', 'Too many sign-ins at once. Try again in a minute.');
  }
  const state = randomUrlToken();
  const nonce = provider.kind === 'oidc' ? randomUrlToken() : null;
  const pkce = newPkce();
  const url = await ctx.client
    .authorizationUrl(provider, {
      redirectUri: redirectUriFor(ctx.env.WEB_ORIGIN, provider.id),
      state,
      nonce,
      codeChallenge: pkce.challenge,
      signInAgain: purpose === 'confirm',
    })
    .catch((error: unknown) => {
      request.log.warn(
        { errorName: (error as Error)?.name, errorMessage: (error as Error)?.message },
        'sign-in provider: could not start',
      );
      throw new ApiError(
        502,
        'provider_unreachable',
        `${provider.label} could not be reached. Try again in a minute.`,
      );
    });
  const browser = await startSignInFlow(ctx.db, {
    provider: provider.id,
    purpose,
    userId,
    state,
    nonce,
    codeVerifier: pkce.verifier,
  });
  setFlowCookie(reply, ctx.env, browser);
  return url;
}

/** On to a page of the app, as a whole address built from the configured origin. */
export function sendTo(reply: FastifyReply, env: Env, pathAndQuery: string) {
  return reply.redirect(`${env.WEB_ORIGIN}${pathAndQuery}`, 302);
}

/** Back to the page the sign-in started from, saying why it did not finish. */
export function sendBack(
  reply: FastifyReply,
  env: Env,
  page: '/login' | typeof ACCOUNT_PAGE,
  problem: SignInProblem,
  provider?: SignInProvider,
) {
  const query = new URLSearchParams({ 'sign-in-error': problem });
  if (provider) query.set('provider', provider);
  return sendTo(
    reply,
    env,
    `${page}?${query.toString()}${page === ACCOUNT_PAGE ? ACCOUNT_SECTION : ''}`,
  );
}

/** The account page, saying a provider was linked. */
export function sendLinked(reply: FastifyReply, env: Env, provider: SignInProvider) {
  return sendTo(reply, env, `${ACCOUNT_PAGE}?linked=${provider}${ACCOUNT_SECTION}`);
}

/**
 * The account page, saying this session is confirmed with a provider. The
 * page goes back to the section that asked, which it noted before leaving.
 */
export function sendConfirmed(reply: FastifyReply, env: Env, provider: SignInProvider) {
  return sendTo(reply, env, `${ACCOUNT_PAGE}?confirmed=${provider}`);
}
