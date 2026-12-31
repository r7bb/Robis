import {
  type Executor,
  personalAccessTokens,
  sessions,
  twoFactor,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { isUuid, type Role, TERMS_VERSION, type UserKind } from '@robis/shared';
import { and, desc, eq, gt, isNull, lt, ne, or, sql } from 'drizzle-orm';
import {
  generateSessionToken,
  hashSessionToken,
  SESSION_IDLE_MS,
  sessionExpiry,
} from './tokens.ts';

export type AuthenticatedUser = {
  id: string;
  email: string;
  name: string;
  /** The app-specific `@handle`. */
  username: string;
  /** A person signed in with a session, or an agent acting with a token (B5). */
  kind: UserKind;
  /**
   * Whether a picture has been chosen. Workspaces are closed to an account
   * without one; see `requireMembership`.
   */
  hasAvatar: boolean;
  /**
   * Whether the stored agreement is to the current `TERMS_VERSION`.
   * Workspaces are closed until it is; see `assertHasAgreed`.
   */
  hasAgreed: boolean;
  /** Whether two-factor sign-in is on (C4); a workspace may require it. */
  hasTwoFactor: boolean;
  /**
   * When this account is a visitor's sandbox, the time it is removed; null
   * for a real account. Anything that reaches outside the sandbox is
   * refused while it is set (`SANDBOX_REFUSED`).
   */
  sandboxUntil: Date | null;
};

/** Only refresh `last_used_at` once an hour, to keep reads from becoming writes. */
const LAST_USED_REFRESH_MS = 60 * 60 * 1000;

export async function createSession(
  db: Executor,
  userId: string,
  userAgent: string | undefined,
): Promise<{ id: string; token: string; expiresAt: Date }> {
  const token = generateSessionToken();
  const expiresAt = sessionExpiry();

  const [made] = await db
    .insert(sessions)
    .values({
      userId,
      tokenHash: hashSessionToken(token),
      expiresAt,
      userAgent: userAgent?.slice(0, 500) ?? null,
    })
    .returning({ id: sessions.id });

  return { id: made!.id, token, expiresAt };
}

export async function resolveSession(
  db: Executor,
  token: string,
): Promise<AuthenticatedUser | null> {
  return (await lookUpSession(db, token, null))?.user ?? null;
}

/**
 * The session and, in the same query, the user's role in `workspaceId`
 * (null when not a member): for a request on a workspace route, which
 * needs both before it can do anything (stage 3, item 28).
 */
export async function resolveSessionIn(
  db: Executor,
  token: string,
  workspaceId: string,
): Promise<{ user: AuthenticatedUser; role: Role | null; requireTwoFactor: boolean } | null> {
  return lookUpSession(db, token, isUuid(workspaceId) ? workspaceId : null);
}

async function lookUpSession(
  db: Executor,
  token: string,
  workspaceId: string | null,
): Promise<{ user: AuthenticatedUser; role: Role | null; requireTwoFactor: boolean } | null> {
  const tokenHash = hashSessionToken(token);

  const base = db
    .select({
      sessionId: sessions.id,
      lastUsedAt: sessions.lastUsedAt,
      id: users.id,
      email: users.email,
      name: users.name,
      username: users.username,
      avatarKind: users.avatarKind,
      avatarRef: users.avatarRef,
      termsVersion: users.termsVersion,
      sandboxUntil: users.sandboxUntil,
      hasTwoFactor: sql<boolean>`exists (select 1 from ${twoFactor} where ${twoFactor.userId} = ${users.id} and ${twoFactor.confirmedAt} is not null)`,
      role: workspaceId ? workspaceMembers.role : sql<null>`null`,
      requireTwoFactor: workspaceId ? workspaces.requireTwoFactor : sql<null>`null`,
    })
    .from(sessions)
    // Sessions are for people. An agent never signs in, so a session row
    // naming one (none should exist) resolves to nobody.
    .innerJoin(users, and(eq(users.id, sessions.userId), eq(users.kind, 'human')));
  const joined = workspaceId
    ? base
        .leftJoin(
          workspaceMembers,
          and(
            eq(workspaceMembers.workspaceId, workspaceId),
            eq(workspaceMembers.userId, users.id),
            // A seat still marked as a course's observer opens nothing (see findMembership).
            isNull(workspaceMembers.observerSince),
          ),
        )
        .leftJoin(workspaces, eq(workspaces.id, workspaceId))
    : base;

  const [row] = await joined
    // Expiry is enforced in the query rather than in JS so an expired session
    // can never be treated as valid by a caller that forgets to check. Both
    // limits: 30 days from sign-in, and 7 days since it was last used.
    .where(
      and(
        eq(sessions.tokenHash, tokenHash),
        gt(sessions.expiresAt, new Date()),
        gt(sessions.lastUsedAt, new Date(Date.now() - SESSION_IDLE_MS)),
      ),
    )
    .limit(1);

  if (!row) return null;
  // A sandbox past its time is over, even in the minutes before it is removed.
  if (row.sandboxUntil && row.sandboxUntil.getTime() <= Date.now()) return null;

  if (Date.now() - row.lastUsedAt.getTime() > LAST_USED_REFRESH_MS) {
    await db.update(sessions).set({ lastUsedAt: new Date() }).where(eq(sessions.id, row.sessionId));
  }

  return {
    user: {
      id: row.id,
      email: row.email,
      name: row.name,
      username: row.username,
      kind: 'human',
      // Both halves, so a row left half-written can never count as a picture.
      hasAvatar: row.avatarKind !== null && row.avatarRef !== null,
      hasAgreed: row.termsVersion === TERMS_VERSION,
      hasTwoFactor: Boolean(row.hasTwoFactor),
      sandboxUntil: row.sandboxUntil,
    },
    role: row.role ?? null,
    requireTwoFactor: Boolean(row.requireTwoFactor),
  };
}

/**
 * Whether a session, by its token's hash, still lets its holder in: the
 * same limits as `resolveSession`, a sandbox's time included, but read
 * without counting as a use. For a socket opened with it and looked at
 * again while it stays open, so an open tab never keeps an idle session
 * alive, and signing out or a sandbox ending closes the tab's feed too.
 */
export async function sessionIsLive(db: Executor, tokenHash: string): Promise<boolean> {
  const now = new Date();
  const [row] = await db
    .select({ id: sessions.id })
    .from(sessions)
    .innerJoin(users, and(eq(users.id, sessions.userId), eq(users.kind, 'human')))
    .where(
      and(
        eq(sessions.tokenHash, tokenHash),
        gt(sessions.expiresAt, now),
        gt(sessions.lastUsedAt, new Date(now.getTime() - SESSION_IDLE_MS)),
        or(isNull(users.sandboxUntil), gt(users.sandboxUntil, now)),
      ),
    )
    .limit(1);
  return Boolean(row);
}

export async function revokeSession(db: Executor, token: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, hashSessionToken(token)));
}

/**
 * Invalidate every session for a user, including the one making the request.
 *
 * Used on password change, which then issues a fresh session for the caller.
 * Rotating the caller's own token rather than sparing it matters: if the
 * password is being changed *because* a token leaked, sparing the current one
 * would leave the attacker signed in.
 */
export async function revokeAllSessions(db: Executor, userId: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.userId, userId));
  // And every API token (C7): a password change or a sign-out everywhere is
  // how someone shuts out a key they no longer trust, and a token is one.
  await db
    .update(personalAccessTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(personalAccessTokens.userId, userId), isNull(personalAccessTokens.revokedAt)));
}

/**
 * Sign out everywhere except here.
 *
 * The current session is identified by its token hash rather than by an id
 * passed in from the caller, so there is no way to ask this to spare someone
 * else's session.
 */
export async function revokeOtherSessions(
  db: Executor,
  userId: string,
  currentToken: string,
): Promise<number> {
  const removed = await db
    .delete(sessions)
    .where(and(eq(sessions.userId, userId), ne(sessions.tokenHash, hashSessionToken(currentToken))))
    .returning({ id: sessions.id });

  return removed.length;
}

/**
 * End one of your other sessions: a lost phone, a borrowed laptop. Never
 * the one asking (signing out is for that) and never anyone else's; both
 * end nothing and answer null, as an unknown id does. Gives back the
 * browser it was, for the account's trail.
 */
export async function revokeSessionById(
  db: Executor,
  userId: string,
  sessionId: string,
  currentToken: string,
): Promise<{ userAgent: string | null } | null> {
  const [removed] = await db
    .delete(sessions)
    .where(
      and(
        eq(sessions.id, sessionId),
        eq(sessions.userId, userId),
        ne(sessions.tokenHash, hashSessionToken(currentToken)),
      ),
    )
    .returning({ userAgent: sessions.userAgent });
  return removed ?? null;
}

export type SessionSummary = {
  id: string;
  createdAt: Date;
  lastUsedAt: Date;
  userAgent: string | null;
  /** True for the session making the request. */
  current: boolean;
};

/**
 * Active sessions for a user.
 *
 * Token hashes never leave this function -- the hash of the caller's token is
 * compared here to mark the current row, and only the flag is returned. A
 * listing that included hashes would turn "see your devices" into "collect
 * every credential you own".
 */
export async function listSessions(
  db: Executor,
  userId: string,
  currentToken: string,
): Promise<SessionSummary[]> {
  const currentHash = hashSessionToken(currentToken);

  const rows = await db
    .select({
      id: sessions.id,
      tokenHash: sessions.tokenHash,
      createdAt: sessions.createdAt,
      lastUsedAt: sessions.lastUsedAt,
      userAgent: sessions.userAgent,
    })
    .from(sessions)
    // Expired rows are swept by a background job, so they can still be present
    // here; showing them as active devices would be wrong.
    .where(and(eq(sessions.userId, userId), gt(sessions.expiresAt, new Date())))
    .orderBy(desc(sessions.lastUsedAt));

  return rows.map(({ tokenHash, ...row }) => ({ ...row, current: tokenHash === currentHash }));
}

export async function deleteExpiredSessions(db: Executor): Promise<void> {
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
}
