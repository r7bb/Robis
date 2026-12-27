import {
  type Executor,
  passkeys,
  sessions,
  signInFlows,
  signInLinks,
  type Tx,
  users,
} from '@robis/database';
import type { SignInProvider } from '@robis/shared';
import { and, count, eq, gt, isNull, lt, ne, sql } from 'drizzle-orm';
import { addressKeptForLastOwner } from './email-change.ts';
import { generateSessionToken, hashSessionToken } from './tokens.ts';

/**
 * Accounts and the other providers linked to them (Google, GitHub, a
 * company's own sign-in), and the sign-ins with them under way.
 *
 * The rules, which keep a provider from becoming a way into somebody
 * else's account:
 * - A provider account signs in only to the Robis account it was linked
 *   to, found by the provider's id for the person, never by address.
 * - One whose checked address matches an existing account is not linked
 *   to it silently: its owner signs in the usual way first and links it
 *   from the account page, which asks for the password.
 * - A link is removed only while another way in remains.
 */

/** Who a provider says someone is, once its answer has been checked. */
export type ProviderIdentity = {
  provider: SignInProvider;
  issuer: string;
  subject: string;
  /** The address the provider has checked, lowercased. */
  email: string;
  /** A name to suggest at sign-up, if it gave one. */
  name: string | null;
};

/**
 * The cookie that ties a sign-in under way to its browser. In production
 * `__Host-`, so the browser insists on Secure, `Path=/` and no domain.
 */
export function signInFlowCookieName(nodeEnv: string): string {
  return nodeEnv === 'production' ? '__Host-robis_sign_in' : 'robis_sign_in';
}

/** Ten minutes from the button to the answer, or from the answer to the sign-up form. */
export const SIGN_IN_FLOW_TTL_MS = 10 * 60_000;

export type FlowPurpose = 'sign_in' | 'link' | 'sign_up' | 'confirm';

const expiry = (now: Date) => new Date(now.getTime() + SIGN_IN_FLOW_TTL_MS);

/**
 * A sign-in with a provider, started: the PKCE verifier, `state` and
 * `nonce` kept here, found again only by the random value returned, which
 * the browser holds in an HttpOnly cookie.
 */
export async function startSignInFlow(
  db: Executor,
  flow: {
    provider: SignInProvider;
    purpose: Exclude<FlowPurpose, 'sign_up'>;
    userId: string | null;
    state: string;
    nonce: string | null;
    codeVerifier: string;
  },
  now: Date = new Date(),
): Promise<string> {
  const browser = generateSessionToken();
  await db.insert(signInFlows).values({
    ...flow,
    browserHash: hashSessionToken(browser),
    expiresAt: expiry(now),
  });
  return browser;
}

/**
 * Forget whatever this browser was in the middle of, so starting again
 * replaces its earlier attempt and one browser holds at most one row.
 */
export async function dropSignInFlow(db: Executor, browser: string): Promise<void> {
  await db.delete(signInFlows).where(eq(signInFlows.browserHash, hashSessionToken(browser)));
}

/**
 * A new person's checked identity, waiting for the sign-up form; the
 * cookie's new value. Whatever the same browser held before (`earlier`,
 * its cookie) is dropped first, so it holds one row at most.
 */
export async function holdSignUp(
  db: Executor,
  identity: ProviderIdentity,
  earlier?: string,
  now: Date = new Date(),
): Promise<string> {
  if (earlier) await dropSignInFlow(db, earlier);
  const browser = generateSessionToken();
  await db.insert(signInFlows).values({
    browserHash: hashSessionToken(browser),
    provider: identity.provider,
    purpose: 'sign_up',
    issuer: identity.issuer,
    subject: identity.subject,
    email: identity.email,
    name: identity.name,
    expiresAt: expiry(now),
  });
  return browser;
}

export type SignInFlow = typeof signInFlows.$inferSelect;

const live = (browser: string, now: Date) =>
  and(eq(signInFlows.browserHash, hashSessionToken(browser)), gt(signInFlows.expiresAt, now));

/**
 * The sign-in this browser started, spent as the provider's answer comes
 * back: it works once, and only before it expires.
 */
export async function takeSignInFlow(
  db: Executor,
  browser: string,
  now: Date = new Date(),
): Promise<SignInFlow | null> {
  const [flow] = await db
    .delete(signInFlows)
    .where(and(live(browser, now), ne(signInFlows.purpose, 'sign_up')))
    .returning();
  return flow ?? null;
}

/** The sign-up this browser holds, read without spending it, for the form to show. */
export async function pendingSignUp(
  db: Executor,
  browser: string,
  now: Date = new Date(),
): Promise<SignInFlow | null> {
  const [flow] = await db
    .select()
    .from(signInFlows)
    .where(and(live(browser, now), eq(signInFlows.purpose, 'sign_up')))
    .limit(1);
  return flow ?? null;
}

/** The sign-up this browser holds, spent inside the transaction that makes the account. */
export async function claimSignUp(
  tx: Tx,
  browser: string,
  now: Date = new Date(),
): Promise<ProviderIdentity | null> {
  const [flow] = await tx
    .delete(signInFlows)
    .where(and(live(browser, now), eq(signInFlows.purpose, 'sign_up')))
    .returning();
  if (!flow?.issuer || !flow.subject || !flow.email) return null;
  return {
    provider: flow.provider as SignInProvider,
    issuer: flow.issuer,
    subject: flow.subject,
    email: flow.email,
    name: flow.name,
  };
}

/** Sign-ins under way from everyone, for a cap on how many may wait at once. */
export async function waitingSignInFlows(db: Executor, now: Date = new Date()): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(signInFlows)
    .where(gt(signInFlows.expiresAt, now));
  return row?.n ?? 0;
}

/** Remove the ones nobody finished; the worker's hourly cleanup. */
export async function deleteExpiredSignInFlows(db: Executor, now: Date = new Date()) {
  await db.delete(signInFlows).where(lt(signInFlows.expiresAt, now));
}

export type SignInDecision =
  | { kind: 'linked'; userId: string; linkId: string }
  | { kind: 'link_first' }
  | { kind: 'address_kept' }
  | { kind: 'new' };

/**
 * What a checked identity may do. Linked already: it signs in to that
 * account. Otherwise an account with its address must link it first, an
 * address another account left this week stays kept for it, and anyone
 * else may make an account (through the sign-up form).
 */
export async function decideSignIn(
  db: Executor,
  identity: ProviderIdentity,
): Promise<SignInDecision> {
  const [linked] = await db
    .select({ linkId: signInLinks.id, userId: users.id })
    .from(signInLinks)
    .innerJoin(users, eq(users.id, signInLinks.userId))
    .where(
      and(
        eq(signInLinks.issuer, identity.issuer),
        eq(signInLinks.subject, identity.subject),
        eq(users.kind, 'human'),
        isNull(users.deletedAt),
      ),
    )
    .limit(1);
  if (linked) return { kind: 'linked', ...linked };

  const [holder] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, identity.email))
    .limit(1);
  if (holder) return { kind: 'link_first' };
  if (await addressKeptForLastOwner(db, identity.email)) return { kind: 'address_kept' };
  return { kind: 'new' };
}

/** A link used to sign in: when, and the address the provider gives now. */
export async function noteLinkUsed(db: Executor, linkId: string, email: string) {
  await db
    .update(signInLinks)
    .set({ lastUsedAt: sql`now()`, email })
    .where(eq(signInLinks.id, linkId));
}

export type LinkOutcome = 'linked' | 'linked_elsewhere' | 'already_linked';

/**
 * Link a provider account to this one. Refused when that provider
 * account is linked to someone else, or this account already has one from
 * the same provider (remove it first). The unique indexes decide a race.
 */
export async function linkSignIn(
  tx: Tx,
  userId: string,
  identity: ProviderIdentity,
): Promise<LinkOutcome> {
  const [made] = await tx
    .insert(signInLinks)
    .values({
      userId,
      provider: identity.provider,
      issuer: identity.issuer,
      subject: identity.subject,
      email: identity.email,
    })
    .onConflictDoNothing()
    .returning({ id: signInLinks.id });
  if (made) return 'linked';
  const [holder] = await tx
    .select({ userId: signInLinks.userId })
    .from(signInLinks)
    .where(and(eq(signInLinks.issuer, identity.issuer), eq(signInLinks.subject, identity.subject)))
    .limit(1);
  return holder && holder.userId !== userId ? 'linked_elsewhere' : 'already_linked';
}

/** The ways into an account: its own password, passkeys, and linked providers. */
export async function waysIn(db: Executor, userId: string) {
  const [account] = await db
    .select({ passwordless: users.passwordless })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const [keys] = await db.select({ n: count() }).from(passkeys).where(eq(passkeys.userId, userId));
  const links = await db
    .select({ provider: signInLinks.provider })
    .from(signInLinks)
    .where(eq(signInLinks.userId, userId));
  return {
    password: account ? !account.passwordless : false,
    passkeys: keys?.n ?? 0,
    providers: links.map((link) => link.provider as SignInProvider),
  };
}

export type UnlinkOutcome = 'unlinked' | 'not_linked' | 'last_way_in';

/**
 * Remove a linked provider, only while another way in remains: a password,
 * a passkey, or another provider. The account's row is locked first, so two
 * removals at once cannot each count the other as the way that remains.
 * Any confirmation waiting in the account's sessions goes with it: one
 * made with the provider just unlinked must not outlive the link.
 */
export async function unlinkSignIn(
  tx: Tx,
  userId: string,
  provider: SignInProvider,
): Promise<UnlinkOutcome> {
  await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update');
  const ways = await waysIn(tx, userId);
  if (!ways.providers.includes(provider)) return 'not_linked';
  const others = ways.providers.filter((linked) => linked !== provider).length;
  if (!ways.password && ways.passkeys === 0 && others === 0) return 'last_way_in';
  await tx
    .delete(signInLinks)
    .where(and(eq(signInLinks.userId, userId), eq(signInLinks.provider, provider)));
  await tx.update(sessions).set({ confirmedUntil: null }).where(eq(sessions.userId, userId));
  return 'unlinked';
}

/** An account's linked providers, for its owner: never anyone else's. */
export async function listSignInLinks(db: Executor, userId: string) {
  return db
    .select({
      provider: signInLinks.provider,
      subject: signInLinks.subject,
      email: signInLinks.email,
      createdAt: signInLinks.createdAt,
      lastUsedAt: signInLinks.lastUsedAt,
    })
    .from(signInLinks)
    .where(eq(signInLinks.userId, userId))
    .orderBy(signInLinks.createdAt);
}

/**
 * Every link and every sign-in under way for an account, removed: from a
 * "this was not me" link (one may be a stranger's) and when the account is
 * deleted.
 */
export async function removeAllSignInLinks(db: Executor, userId: string) {
  await db.delete(signInLinks).where(eq(signInLinks.userId, userId));
  await db.delete(signInFlows).where(eq(signInFlows.userId, userId));
}
