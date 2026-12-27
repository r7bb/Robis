import { type Executor, sessions, signInLinks } from '@robis/database';
import { and, eq, gt } from 'drizzle-orm';
import type { ProviderIdentity } from './sign-in-links.ts';
import { hashSessionToken } from './tokens.ts';

/**
 * Confirming it is you with a provider, in place of the password.
 *
 * Deleting the account, taking a copy of it and linking another provider
 * ask for the password again. Someone who signed up with Google has no
 * password of their own, so they may sign in to that same provider
 * account again instead: the answer must come back for the provider
 * account already linked to them (same issuer, same subject), to the
 * session that asked, and it then counts for ten minutes in that session
 * only. A session is still not enough on its own: what is left behind on a
 * borrowed laptop cannot do these things without the provider too.
 */

/** How long a session counts as just confirmed. */
export const CONFIRMATION_TTL_MS = 10 * 60_000;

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
  /** Confirmed with a provider in the last ten minutes: nothing more to ask. */
  | 'confirmed'
  /** No password typed, and none confirmed with a provider either. */
  | 'password_required'
  /** No password of its own: confirm with a linked provider first. */
  | 'confirm_with_provider'
  /** No password and no linked provider: only a reset can help. */
  | 'no_password';

export function howToConfirm(given: {
  password: string;
  passwordless: boolean;
  sessionConfirmed: boolean;
  linkedProviders: number;
}): Confirmation {
  if (given.password && !given.passwordless) return 'check_password';
  if (given.sessionConfirmed) return 'confirmed';
  if (!given.passwordless) return 'password_required';
  return given.linkedProviders > 0 ? 'confirm_with_provider' : 'no_password';
}

/**
 * Back from the provider: when it answered for the account linked to this
 * person, the session that asked counts as confirmed for ten minutes.
 */
export async function confirmSessionWithProvider(
  db: Executor,
  ask: { userId: string; sessionToken: string; identity: ProviderIdentity },
  now: Date = new Date(),
): Promise<'confirmed' | 'wrong_account' | 'signed_out'> {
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
