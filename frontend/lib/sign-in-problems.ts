import { isSignInProblem, isSignInProvider, type SignInProblem } from '@robis/shared';
import type { MessageKey } from './i18n/messages/en.ts';

/**
 * What a page says when a sign-in with Google, GitHub or a company's own
 * sign-in comes back without finishing: the API sends the browser back
 * with `?sign-in-error=<problem>&provider=<id>`, and this turns that into
 * plain words. Anything else in the address is ignored.
 */

const PROBLEM_KEYS: Record<SignInProblem, MessageKey> = {
  expired: 'signInProblem.expired',
  cancelled: 'signInProblem.cancelled',
  provider_failed: 'signInProblem.providerFailed',
  unverified_email: 'signInProblem.unverifiedEmail',
  link_first: 'signInProblem.linkFirst',
  address_kept: 'signInProblem.addressKept',
  invite_only: 'signInProblem.inviteOnly',
  linked_elsewhere: 'signInProblem.linkedElsewhere',
  already_linked: 'signInProblem.alreadyLinked',
  signed_out: 'signInProblem.signedOut',
  two_factor_unavailable: 'signInProblem.twoFactorUnavailable',
  wrong_account: 'signInProblem.wrongAccount',
  reauth_needed: 'signInProblem.reauthNeeded',
};

export type ReturnedProblem = { key: MessageKey; provider: string | null };

/** The problem a page was sent back with, or null when there is none it knows. */
export function returnedProblem(search: string): ReturnedProblem | null {
  const params = new URLSearchParams(search);
  const problem = params.get('sign-in-error');
  if (!isSignInProblem(problem)) return null;
  const provider = params.get('provider');
  return { key: PROBLEM_KEYS[problem], provider: isSignInProvider(provider) ? provider : null };
}

/** The address without what the sign-in sent back, so a reload does not say it again. */
export function withoutReturn(href: string): string {
  const url = new URL(href);
  for (const name of ['sign-in-error', 'provider', 'linked']) url.searchParams.delete(name);
  return `${url.pathname}${url.search}${url.hash}`;
}

/** The challenge the API sent for the code step, in the address's fragment, or null. */
export function twoFactorChallengeIn(hash: string): string | null {
  const match = /^#two-factor=([A-Za-z0-9_-]{20,200})$/.exec(hash);
  return match ? match[1]! : null;
}
