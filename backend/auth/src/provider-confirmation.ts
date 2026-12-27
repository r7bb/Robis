import { type Executor, sessions, signInLinks } from '@robis/database';
import { canConfirmWith, type SignInProvider } from '@robis/shared';
import { and, eq, gt } from 'drizzle-orm';
import type { ProviderIdentity } from './sign-in-links.ts';
import { hashSessionToken } from './tokens.ts';

/**
 * Confirming it is you with a provider, in place of the password.
 *
 * Deleting the account, taking a copy of it and linking another provider
 * ask for the password again. Someone who signed up with Google has no
 * password of their own, so they may sign in to that same provider
 * account again instead. The provider is made to ask them to sign in
 * again, not just wave through a session it remembers (`prompt=login`,
 * `max_age=0`), and its token must say they did so in the last two
 * minutes. The answer must come back for the provider account already
 * linked to them (same issuer, same subject), to the session that asked,
 * and it then counts once, within five minutes, in that session only. A
 * session is still not enough on its own: what is left behind on a
 * borrowed laptop cannot do these things without the provider too.
 *
 * Only an account with no password of its own confirms this way; one with
 * a password is always asked for it. GitHub cannot be made to ask again,
 * so it never confirms: an account whose only provider is GitHub sets a
 * password from a reset link instead.
 */

/** How long a confirmation waits to be used, once. */
export const CONFIRMATION_TTL_MS = 5 * 60_000;

/** How long ago the person may have signed in at the provider, for it to count. */
export const CONFIRMATION_MAX_AUTH_AGE_SECONDS = 120;

/** Whether the provider's answer is the very provider account linked to this person. */
export function sameProviderAccount(
  link: { issuer: string; subject: string } | null | undefined,
  identity: Pick<ProviderIdentity, 'issuer' | 'subject'>,
): boolean {
  return !!link && link.issuer === identity.issuer && link.subject === identity.subject;
}

/** What a route asking for the password does with what it was given. */
export type Confirmation =
  /** Check the password typed. */
  | 'check_password'
  /** No password of its own, and confirmed with a provider just now: spend that. */
  | 'confirmed'
  /** The account has a password, and none was typed. */
  | 'password_required'
  /** No password of its own: confirm with a linked provider first. */
  | 'confirm_with_provider'
  /** No password, and only providers that cannot confirm (GitHub): set one from a reset link. */
  | 'set_password'
  /** No password and no linked provider: only a reset can help. */
  | 'no_password';

export function howToConfirm(given: {
  password: string;
  passwordless: boolean;
  sessionConfirmed: boolean;
  linked: readonly SignInProvider[];
}): Confirmation {
  // A provider confirmation never stands in for a password the account has.
  if (!given.passwordless) return given.password ? 'check_password' : 'password_required';
  if (given.sessionConfirmed) return 'confirmed';
  if (given.linked.some(canConfirmWith)) return 'confirm_with_provider';
  return given.linked.length > 0 ? 'set_password' : 'no_password';
}

/**
 * Back from the provider: when it answered for the account linked to this
 * person, the session that asked counts as confirmed, once, for five minutes.
 */
export async function confirmSessionWithProvider(
  db: Executor,
  ask: { userId: string; sessionToken: string; identity: ProviderIdentity },
  now: Date = new Date(),
): Promise<'confirmed' | 'wrong_account' | 'signed_out' | 'reauth_needed'> {
  // One that cannot be made to ask again never confirms, whatever it says.
  if (!canConfirmWith(ask.identity.provider)) return 'reauth_needed';
  const [link] = await db
    .select({ issuer: signInLinks.issuer, subject: signInLinks.subject })
    .from(signInLinks)
    .where(and(eq(signInLinks.userId, ask.userId), eq(signInLinks.provider, ask.identity.provider)))
    .limit(1);
  if (!sameProviderAccount(link, ask.identity)) return 'wrong_account';
  const confirmed = await db
    .update(sessions)
    .set({ confirmedUntil: new Date(now.getTime() + CONFIRMATION_TTL_MS) })
    .where(
      and(
        eq(sessions.tokenHash, hashSessionToken(ask.sessionToken)),
        eq(sessions.userId, ask.userId),
        gt(sessions.expiresAt, now),
      ),
    )
    .returning({ id: sessions.id });
  return confirmed.length > 0 ? 'confirmed' : 'signed_out';
}

/** Until when this session counts as confirmed with a provider, or null. */
export async function sessionConfirmedUntil(
  db: Executor,
  sessionToken: string | undefined,
  userId: string,
  now: Date = new Date(),
): Promise<Date | null> {
  if (!sessionToken) return null;
  const [row] = await db
    .select({ until: sessions.confirmedUntil })
    .from(sessions)
    .where(
      and(
        eq(sessions.tokenHash, hashSessionToken(sessionToken)),
        eq(sessions.userId, userId),
        gt(sessions.confirmedUntil, now),
      ),
    )
    .limit(1);
  return row?.until ?? null;
}

/**
 * Use this session's confirmation, once: it is cleared in the same
 * statement that finds it still good, so two requests at once cannot both
 * use it. False when there was none left to use.
 */
export async function spendSessionConfirmation(
  db: Executor,
  sessionToken: string | undefined,
  userId: string,
  now: Date = new Date(),
): Promise<boolean> {
  if (!sessionToken) return false;
  const spent = await db
    .update(sessions)
    .set({ confirmedUntil: null })
    .where(
      and(
        eq(sessions.tokenHash, hashSessionToken(sessionToken)),
        eq(sessions.userId, userId),
        gt(sessions.confirmedUntil, now),
      ),
    )
    .returning({ id: sessions.id });
  return spent.length > 0;
}
