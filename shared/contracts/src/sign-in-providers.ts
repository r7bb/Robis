/**
 * The other providers a person may sign in with, as the operator turns
 * them on: Google, GitHub, and one OpenID Connect provider of the
 * operator's choosing (a company's own sign-in). Off unless configured.
 */
export const SIGN_IN_PROVIDERS = ['google', 'github', 'oidc'] as const;
export type SignInProvider = (typeof SIGN_IN_PROVIDERS)[number];

export function isSignInProvider(value: unknown): value is SignInProvider {
  return (SIGN_IN_PROVIDERS as readonly unknown[]).includes(value);
}

/**
 * Whether a provider can stand in for the password when confirming it is
 * you. Only one that can be made to ask the person to sign in again, and
 * says when they did (OpenID Connect's `prompt=login`, `max_age` and
 * `auth_time`), can: GitHub cannot, so a GitHub session left open in the
 * same browser would be enough, and it never confirms.
 */
export function canConfirmWith(provider: SignInProvider): boolean {
  return provider !== 'github';
}

/**
 * Why a sign-in with a provider came back to the sign-in page or the
 * account page, as the `sign-in-error` it is sent back with. The page says
 * each in plain words.
 */
export const SIGN_IN_PROBLEMS = [
  // The ten minutes ran out, or the answer came to another browser.
  'expired',
  // The person said no at the provider.
  'cancelled',
  // The provider said no, or its answer did not check out.
  'provider_failed',
  // The provider gave no address it has checked.
  'unverified_email',
  // An account has this address: sign in the usual way, then link it.
  'link_first',
  // The address left another account this week and is kept for it.
  'address_kept',
  // Sign-up is by invitation for now, and this address has none.
  'invite_only',
  // That provider account is already linked to another Robis account.
  'linked_elsewhere',
  // This account already has one of these linked.
  'already_linked',
  // Signed out, or signed in as someone else, before the answer came.
  'signed_out',
  // Two-factor sign-in is on but the server cannot check codes now.
  'two_factor_unavailable',
  // Confirming it is you: the provider answered for another of its accounts.
  'wrong_account',
  // Confirming it is you: the provider did not ask the person to sign in again just now.
  'reauth_needed',
] as const;
export type SignInProblem = (typeof SIGN_IN_PROBLEMS)[number];

export function isSignInProblem(value: unknown): value is SignInProblem {
  return (SIGN_IN_PROBLEMS as readonly unknown[]).includes(value);
}
