import { randomBytes } from 'node:crypto';
import {
  addressKeptForLastOwner,
  changeStillWaiting,
  createSignInChallenge,
  hashPassword,
  hashSessionToken,
  hasTwoFactor,
  listSessions,
  revokeAllSessions,
  revokeAuthTokens,
  revokeOtherSessions,
  revokeSession,
  revokeSessionById,
  revokeSignInChallenges,
  verifyPassword,
} from '@robis/auth';
import {
  type AccountEventOptions,
  type AccountEventType,
  canHoldAnother,
  claimSignup,
  type Database,
  deferAccountEvent,
  lockUsername,
  pgErrorCode,
  recordAccountEvent,
  recordAccountEventNow,
  releaseUsername,
  signups,
  type Tx,
  UNIQUE_VIOLATION,
  usernameClaim,
  users,
} from '@robis/database';
import { describeBrowser } from '@robis/mailer';
import {
  canonicalZone,
  contracts,
  isLocale,
  liveStatus,
  MAX_USERNAME_HOLDS,
  TERMS_VERSION,
  usernameProblem,
} from '@robis/shared';
import { and, eq, gt, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { RateLimits } from '../app.ts';
import { serve } from '../contract.ts';
import { assertPasswordAllowed, isRefusedDemoPassword } from '../demo-password.ts';
import type { Env } from '../env.ts';
import { ApiError } from '../errors.ts';
import { avatarOf } from '../media/avatars.ts';
import { currentUser, requireAuth, sessionToken } from '../plugins/authz.ts';
import { networkOf } from '../plugins/client-network.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { admitSignInAttempt, clearSignInFailures } from '../plugins/sign-in-waits.ts';
import { sessionCookieOptions, startSession } from '../session-cookie.ts';
import { twoFactorKeyOf, twoFactorUnavailable } from '../two-factor-key.ts';

/** Failed sign-ins for one account within this window are one history entry. */
const FAILED_SIGN_IN_WINDOW_MS = 5 * 60_000;

/**
 * A sign-up refused inside its transaction, thrown so the link it claimed
 * is given back. Carries the address for the 409 the caller is shown.
 */
/**
 * Before a new account is made: an address another account left this week
 * is kept for it (its warning may yet put it back), and a username let go
 * recently is held for its last owner. A taken name (or a lookalike of one)
 * is left to the unique indexes, which cannot lose a race.
 */
async function refuseIfKept(tx: Tx, email: string, username: string) {
  if (await addressKeptForLastOwner(tx, email)) throw new RegistrationRefused('kept', email);
  await lockUsername(tx, username);
  if ((await usernameClaim(tx, username, null)) === 'held') {
    throw new RegistrationRefused('held', email);
  }
}

class RegistrationRefused extends Error {
  constructor(
    readonly reason: 'held' | 'taken' | 'kept',
    readonly email: string,
  ) {
    super(`registration refused: ${reason}`);
  }
}

/**
 * Let a sign-in try through, counted, or refuse it while its address is
 * waiting after wrong passwords from here (C4). Refused before the password
 * is even looked at: a guess made during the wait is not checked at all,
 * right or wrong.
 */
async function admitSignInTry(request: FastifyRequest, email: string, reply: FastifyReply) {
  // Counted now, before the password is checked, and judged on the count
  // before it in the same step: tries sent all at once are counted one by
  // one, not all let through as the first (C4, A6).
  const waitMs = await admitSignInAttempt(request.server.rateStore, email, request.ip).catch(
    (error: unknown) => {
      // As the request limits do: a store that cannot be reached lets the
      // try through, logged, rather than lock everyone out (A6).
      request.log.warn({ err: error }, 'sign-in wait: store unreachable, try allowed');
      return 0;
    },
  );
  if (waitMs === 0) return;
  const seconds = Math.ceil(waitMs / 1000);
  reply.header('retry-after', String(seconds));
  const when = seconds < 90 ? `${seconds} seconds` : `${Math.ceil(seconds / 60)} minutes`;
  throw new ApiError(
    429,
    'sign_in_wait',
    `Too many wrong passwords for this address. Try again in ${when}, or reset your password.`,
  );
}

/** Times a person may change a setting of theirs (time zone, weekly summary) in a minute: a few is plenty. */
const LOCAL_TIME_PER_MINUTE = 10;

export async function authRoutes(
  app: FastifyInstance,
  opts: { db: Database; env: Env; limits: RateLimits },
) {
  const { db, env, limits } = opts;
  const twoFactorKey = twoFactorKeyOf(env);

  /**
   * Verified when no user matches, so a login attempt costs the same whether or
   * not the address is registered -- otherwise response timing reveals which
   * emails have accounts. Derived from `hashPassword` rather than hardcoded, so
   * it cannot drift out of sync with the real cost parameters.
   */
  const dummyDigest = await hashPassword(randomBytes(32).toString('hex'));

  /**
   * Record an account event without letting a failure to record it fail
   * the request. The change it describes (a session made or revoked, a
   * password changed) has already happened; answering 500 would tell the
   * person it had not. A miss is logged instead.
   */
  async function recordAccountEventSafely(
    userId: string,
    eventType: AccountEventType,
    options: AccountEventOptions,
  ) {
    try {
      await recordAccountEventNow(db, userId, eventType, options);
    } catch (error) {
      app.log.error({ err: error, eventType }, 'account trail: event not recorded');
    }
  }

  /**
   * Record a failed sign-in after the reply has gone.
   *
   * Only an existing account has a trail to write to, so writing before the
   * reply would make a wrong password for a real address slower to refuse
   * than any password for an unknown one: an existence oracle. Written
   * afterwards, the reply takes the same time either way.
   */
  function recordFailedSignInLater(userId: string, requestId: string) {
    deferAccountEvent(
      db,
      userId,
      'auth.sign_in_failed',
      // A burst of guesses is one entry, not hundreds.
      { requestId, coalesceWithinMs: FAILED_SIGN_IN_WINDOW_MS },
      (error) => app.log.error({ err: error }, 'account trail: failed sign-in not recorded'),
    );
  }

  /** What an API response may say about an account. */
  const PUBLIC_USER = {
    id: users.id,
    email: users.email,
    name: users.name,
    username: users.username,
  };

  /**
   * Which unique field a failed insert hit. The email check keeps the
   * existing behaviour (sign-up has always said an address is taken); the
   * username is public within the app by design.
   */
  async function registrationConflict(email: string) {
    // Email first, in its own lookup: when both clash, the address is the
    // one the person cannot change their way out of, so it is said first.
    const [byEmail] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    return byEmail
      ? ApiError.conflict('An account with that email already exists', 'email_taken')
      : ApiError.conflict('That username is taken', 'username_taken');
  }

  const termsChanged = () =>
    ApiError.conflict(
      'The terms changed while this page was open; reload to see them',
      'terms_changed',
    );

  // Said only to the holder of the link, who owns the inbox it names.
  const addressKept = () =>
    ApiError.conflict(
      'That address left another Robis account this week and is kept for it for now; try again in a few days',
      'email_held',
    );

  const usernameHeld = () =>
    ApiError.conflict(
      'That username was let go recently, and is held for its last owner for now',
      'username_held',
    );

  const signupLinkInvalid = () =>
    ApiError.badRequest(
      'That sign-up link has expired or was already used; start again from the sign-up page',
      'signup_link_invalid',
    );

  /**
   * Lock both names' keys, then refuse the new one if someone else has or
   * holds it, or if this account already holds as many old names as it may.
   */
  async function assertCanRename(tx: Tx, userId: string, previous: string, next: string) {
    await lockUsername(tx, previous, next);
    const claim = await usernameClaim(tx, next, userId);
    if (claim === 'taken') throw ApiError.conflict('That username is taken', 'username_taken');
    if (claim === 'held') throw usernameHeld();
    if (!(await canHoldAnother(tx, userId, next))) {
      throw ApiError.conflict(
        `You can hold ${MAX_USERNAME_HOLDS} old usernames at a time; one frees up when its 90 days end`,
        'too_many_renames',
      );
    }
  }

  const cookieOptions = sessionCookieOptions(env);

  /*
   * Credential endpoints are throttled per address. Argon2 makes each attempt
   * expensive by design, which protects the password but also makes this a
   * cheap way to burn server CPU -- the limit protects the server.
   */
  const credentialLimit = rateLimit({
    name: 'auth',
    limit: limits.authPerMinute,
    windowMs: 60_000,
  });

  serve(
    app,
    contracts['auth.register'],
    { preHandler: credentialLimit },
    async (request, { body: input }, reply) => {
      // The form showed terms that have since changed: agreeing to those is
      // not agreeing to these, so the page is asked to reload first.
      if (input.termsVersion !== undefined && input.termsVersion !== TERMS_VERSION) {
        throw termsChanged();
      }
      const agreed = input.termsVersion === TERMS_VERSION;
      assertPasswordAllowed(env, input.password);

      // The link stands for the address: whoever opened it can read that
      // inbox, so the account starts with the address confirmed. Looked up
      // here only to refuse a dead link before hashing a password; the claim
      // that counts is made inside the transaction.
      const tokenHash = hashSessionToken(input.token);
      const [signup] = await db
        .select({ id: signups.id })
        .from(signups)
        .where(and(eq(signups.tokenHash, tokenHash), gt(signups.expiresAt, sql`now()`)))
        .limit(1);
      if (!signup) throw signupLinkInvalid();
      const passwordHash = await hashPassword(input.password);

      const outcome = await db
        .transaction(async (tx) => {
          // First, so a second finish with the same link waits here and then
          // finds it used. Thrown refusals below roll the claim back.
          const email = await claimSignup(tx, tokenHash);
          if (!email) throw signupLinkInvalid();
          await refuseIfKept(tx, email, input.username);

          const [row] = await tx
            .insert(users)
            .values({
              email,
              name: input.name,
              username: input.username,
              passwordHash,
              emailVerifiedAt: sql`now()`,
              // The name was chosen on this form.
              usernameConfirmedAt: sql`now()`,
              // Agreed just now, but only if the form said which terms it
              // showed; a client that did not is asked on its first visit.
              ...(agreed
                ? {
                    ageConfirmedAt: sql`now()`,
                    termsVersion: TERMS_VERSION,
                    termsAcceptedAt: sql`now()`,
                  }
                : {}),
            })
            // Losing the race on any unique index returns no row, which we
            // translate into the same 409 as the checked case. Doing this
            // instead of a SELECT-then-INSERT removes the race entirely.
            .onConflictDoNothing()
            .returning(PUBLIC_USER);
          if (!row) throw new RegistrationRefused('taken', email);
          if (agreed) {
            await recordAccountEvent(tx, row.id, 'auth.terms_accepted', {
              payload: { termsVersion: TERMS_VERSION },
              requestId: request.id,
            });
          }
          return row;
        })
        .catch((error: unknown) => {
          if (error instanceof RegistrationRefused) return error;
          throw error;
        });

      if (outcome instanceof RegistrationRefused && outcome.reason === 'kept') {
        throw addressKept();
      }
      if (outcome instanceof RegistrationRefused) {
        // Only the holder of the link sees email_taken, and they own the
        // inbox it names, so this tells nobody else anything. The address is
        // still said first when it is taken too.
        const conflict = await registrationConflict(outcome.email);
        throw outcome.reason === 'held' && conflict.code !== 'email_taken'
          ? usernameHeld()
          : conflict;
      }
      const user = outcome;
      // Checked against the contract before any session exists, so an answer
      // that does not fit is a 500 with no cookie, not a 500 with one.
      const answer = contracts['auth.register'].response.parse({ user });

      await startSession(db, env, request, reply, user.id);

      return answer;
    },
  );

  serve(
    app,
    contracts['auth.login'],
    { preHandler: credentialLimit },
    async (request, { body: input }, reply) => {
      await admitSignInTry(request, input.email, reply);
      const [user] = await db
        .select({ ...PUBLIC_USER, passwordHash: users.passwordHash })
        .from(users)
        // People only: an agent never signs in (B5), so its address is
        // answered exactly as an unknown one.
        .where(and(eq(users.email, input.email), eq(users.kind, 'human')))
        .limit(1);

      // Verified first either way, so a refused demo password costs the same
      // time as a wrong one and the answer reveals nothing.
      const matches = await verifyPassword(user?.passwordHash ?? dummyDigest, input.password);
      const ok = matches && !isRefusedDemoPassword(env, input.password);

      // One message for both failure modes: a distinct "no such account" reply
      // would let anyone test whether an address is registered.
      if (!ok || !user) {
        if (user) recordFailedSignInLater(user.id, request.id);
        throw ApiError.unauthorized('Invalid email or password');
      }
      await clearSignInFailures(request.server.rateStore, input.email).catch((error: unknown) =>
        request.log.warn({ err: error }, 'sign-in wait: not cleared'),
      );

      // With two-factor on, the password is only the first half: no session
      // until a code is given (C4).
      if (await hasTwoFactor(db, user.id)) {
        if (!twoFactorKey) throw twoFactorUnavailable();
        const { token: challenge, expiresAt } = await createSignInChallenge(db, user.id);
        return { twoFactor: { challenge, expiresAt } };
      }

      // Checked before the session exists, as on register.
      const answer = contracts['auth.login'].response.parse({
        user: { id: user.id, email: user.email, name: user.name, username: user.username },
      });

      await startSession(db, env, request, reply, user.id);
      await recordAccountEventSafely(user.id, 'auth.signed_in', { requestId: request.id });

      return answer;
    },
  );

  serve(app, contracts['auth.logout'], {}, async (request, _input, reply) => {
    const token = sessionToken(request);
    if (token) await revokeSession(db, token);
    if (request.user) {
      await recordAccountEventSafely(request.user.id, 'auth.signed_out', {
        requestId: request.id,
      });
    }

    reply.clearCookie(app.sessionCookieName, cookieOptions);
    return { ok: true as const };
  });

  /**
   * Who the caller is.
   *
   * Verification status is read here rather than carried on the session,
   * because the session row is resolved on every authenticated request and the
   * gateway shares that path -- paying for an extra column everywhere to serve
   * one rarely-hit endpoint is the wrong trade. This is one indexed lookup by
   * primary key.
   */
  // For pages anyone may visit: a plain yes or no, so a visitor meets no 401.
  serve(app, contracts['auth.session'], {}, async (request) => ({
    signedIn: request.user !== undefined && request.user !== null,
  }));

  serve(app, contracts['auth.me'], { preHandler: requireAuth }, async (request) => {
    const user = currentUser(request);

    const [row] = await db
      .select({
        emailVerifiedAt: users.emailVerifiedAt,
        pendingEmail: users.pendingEmail,
        pendingEmailAt: users.pendingEmailAt,
        avatarKind: users.avatarKind,
        avatarRef: users.avatarRef,
        avatarUpdatedAt: users.avatarUpdatedAt,
        termsVersion: users.termsVersion,
        usernameConfirmedAt: users.usernameConfirmedAt,
        passwordGivenAt: users.passwordGivenAt,
        localTimeZone: users.localTimeZone,
        weeklySummary: users.weeklySummary,
        locale: users.locale,
        statusEmoji: users.statusEmoji,
        statusText: users.statusText,
        statusUntil: users.statusUntil,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);

    const { hasAvatar: _picture, hasAgreed: _agreed, hasTwoFactor: _twoFactor, ...profile } = user;
    return {
      user: {
        ...profile,
        // What the app asks before anything else, and what it already has.
        consent: {
          needed: row?.termsVersion !== TERMS_VERSION,
          termsVersion: row?.termsVersion ?? null,
          current: TERMS_VERSION,
        },
        usernameConfirmed: Boolean(row?.usernameConfirmedAt),
        passwordChosen: !row?.passwordGivenAt,
        emailVerified: Boolean(row?.emailVerifiedAt),
        emailVerifiedAt: row?.emailVerifiedAt ?? null,
        // A change whose link has died is no longer waiting.
        pendingEmail:
          row?.pendingEmail && changeStillWaiting(row.pendingEmailAt) ? row.pendingEmail : null,
        twoFactorEnabled: user.hasTwoFactor,
        // Null until a picture is chosen, which is what the app's welcome
        // step checks before letting someone in.
        avatar: row ? avatarOf({ id: user.id, ...row }) : null,
        localTimeZone: row?.localTimeZone ?? null,
        status: row ? liveStatus(row, new Date()) : null,
        weeklySummary: row?.weeklySummary ?? false,
        locale: isLocale(row?.locale) ? row?.locale : null,
        createdAt: row?.createdAt ?? null,
      },
    };
  });

  /*
   * Sharing a time zone: the person's own choice, made and unmade by them, in
   * a zone the server knows, so a teammate's page can say what time it is
   * for them. It hints at where they are, so nothing sets it for them.
   */
  serve(
    app,
    contracts['auth.setLocalTime'],
    {
      preHandler: [
        requireAuth,
        rateLimit({ name: 'local-time', limit: LOCAL_TIME_PER_MINUTE, windowMs: 60_000 }),
      ],
    },
    async (request, { body }) => {
      const user = currentUser(request);
      const zone = body.timeZone === null ? null : canonicalZone(body.timeZone);
      if (body.timeZone !== null && !zone) {
        throw ApiError.badRequest('That is not a time zone Robis knows', 'bad_time_zone');
      }
      await db
        .update(users)
        .set({ localTimeZone: zone, updatedAt: new Date() })
        .where(eq(users.id, user.id));
      return { localTimeZone: zone };
    },
  );

  /*
   * The Monday summary: on or off, by the person only. It is mail they
   * asked for, so nothing turns it on for them, and its emails carry a link
   * that turns it off without signing in.
   */
  serve(
    app,
    contracts['auth.setWeeklySummary'],
    {
      preHandler: [
        requireAuth,
        rateLimit({ name: 'weekly-summary', limit: LOCAL_TIME_PER_MINUTE, windowMs: 60_000 }),
      ],
    },
    async (request, { body }) => {
      const user = currentUser(request);
      await db
        .update(users)
        .set({ weeklySummary: body.enabled, updatedAt: new Date() })
        .where(eq(users.id, user.id));
      return { weeklySummary: body.enabled };
    },
  );

  /*
   * The language Robis speaks to the person, kept on the account so every
   * device they sign in on follows it. Theirs alone to set; null hands the
   * choice back to each browser.
   */
  serve(
    app,
    contracts['auth.setLocale'],
    {
      preHandler: [
        requireAuth,
        rateLimit({ name: 'locale', limit: LOCAL_TIME_PER_MINUTE, windowMs: 60_000 }),
      ],
    },
    async (request, { body }) => {
      const user = currentUser(request);
      await db
        .update(users)
        .set({ locale: body.locale, updatedAt: new Date() })
        .where(eq(users.id, user.id));
      return { locale: body.locale };
    },
  );

  /*
   * Renames are throttled: an account cycling through names is either a bug
   * or someone trying to wear another person's old handle, and each rename
   * holds a name for 90 days.
   */
  const profileLimit = rateLimit({
    name: 'profile-update',
    limit: limits.authPerMinute,
    windowMs: 60_000,
  });

  serve(
    app,
    contracts['auth.updateMe'],
    { preHandler: [requireAuth, profileLimit] },
    async (request, { body: input }) => {
      const user = currentUser(request);

      try {
        const updated = await db.transaction(async (tx) => {
          // The current name, read under a row lock: two renames at once must
          // not both release the same old name.
          const [current] = await tx
            .select({ username: users.username })
            .from(users)
            .where(eq(users.id, user.id))
            .for('update');
          const previous = current?.username ?? user.username;
          const next = input.username;
          const renaming = next !== undefined && next !== previous;

          if (renaming) await assertCanRename(tx, user.id, previous, next!);

          const [row] = await tx
            .update(users)
            // Choosing a new name is confirming one.
            .set({
              ...input,
              ...(renaming ? { usernameConfirmedAt: new Date() } : {}),
              updatedAt: new Date(),
            })
            .where(eq(users.id, user.id))
            .returning(PUBLIC_USER);
          // Gone mid-request (deleted from another session): nothing to answer with.
          if (!row) throw ApiError.notFound('Account not found');

          if (renaming) {
            await releaseUsername(tx, user.id, previous, next!);
            // That it happened, not the names: the history table holds those,
            // for as long as the hold lasts.
            await recordAccountEvent(tx, user.id, 'auth.username_changed', {
              requestId: request.id,
            });
          }
          return row;
        });

        return { user: updated };
      } catch (error) {
        // Someone took the name between the check and the write; the unique
        // index decided, and the answer is the same as the checked case.
        if (pgErrorCode(error) === UNIQUE_VIOLATION) {
          throw ApiError.conflict('That username is taken', 'username_taken');
        }
        throw error;
      }
    },
  );

  /**
   * Whether a username can be had, for the sign-up and settings forms.
   *
   * Throttled like the credential routes: usernames are visible inside the
   * app anyway, but an unthrottled lookup is a cheap way to list them all.
   */
  const availabilityLimit = rateLimit({
    name: 'username-available',
    limit: limits.authPerMinute * 6,
    windowMs: 60_000,
    // By address, signed in or not: per account, a handful of fresh sign-ups
    // would each bring their own budget and multiply it. IPv6 by its /64 (A6).
    key: (request) => networkOf(request.ip),
  });

  serve(
    app,
    contracts['auth.usernameAvailable'],
    { preHandler: availabilityLimit },
    async (request, { query: { username } }) => {
      // A repeated parameter arrives as an array; anything but one string is
      // simply not a username.
      const candidate = typeof username === 'string' ? username.trim().toLowerCase() : '';

      const problem = usernameProblem(candidate);
      if (problem) return { username: candidate, available: false, reason: problem };

      // Your own current name, in any spelling, counts as available to you,
      // and so does a name of yours that is being held.
      const claim = await usernameClaim(db, candidate, request.user?.id ?? null);
      return {
        username: candidate,
        available: claim === 'free',
        reason: claim === 'free' ? null : claim,
      };
    },
  );

  /**
   * Change password.
   *
   * Throttled with the same budget as login, because it verifies a password
   * and is therefore the same CPU cost to an attacker.
   *
   * Every session is revoked and a new one issued for the caller. Sparing the
   * current session would be friendlier, but someone changing their password
   * because a device was stolen expects that device to be signed out -- and if
   * the current token is the leaked one, sparing it defeats the exercise.
   */
  serve(
    app,
    contracts['auth.changePassword'],
    { preHandler: [requireAuth, credentialLimit] },
    async (request, { body: input }, reply) => {
      const user = currentUser(request);

      const [row] = await db
        .select({ passwordHash: users.passwordHash })
        .from(users)
        .where(eq(users.id, user.id))
        .limit(1);

      if (!row) throw ApiError.unauthorized('Not signed in');

      if (!(await verifyPassword(row.passwordHash, input.currentPassword))) {
        throw ApiError.badRequest('Current password is incorrect', 'bad_password');
      }

      assertPasswordAllowed(env, input.newPassword);

      // Rejected before hashing, since a no-op change would revoke every
      // session for nothing.
      if (await verifyPassword(row.passwordHash, input.newPassword)) {
        throw ApiError.badRequest('New password must differ from the current one', 'same_password');
      }

      await db
        .update(users)
        // Their own now, whoever set the last one.
        .set({ passwordHash: await hashPassword(input.newPassword), passwordGivenAt: null })
        .where(eq(users.id, user.id));

      await revokeAllSessions(db, user.id);
      // A half-done sign-in, made with the old password, goes too.
      await revokeSignInChallenges(db, user.id);

      // Someone changing their password because their mailbox was exposed
      // still has a live reset link until it expires. Retire it here, or the
      // change they just made can be undone by an old email.
      await revokeAuthTokens(db, user.id, 'password_reset');

      await startSession(db, env, request, reply, user.id);
      await recordAccountEventSafely(user.id, 'auth.password_changed', {
        requestId: request.id,
      });

      return { ok: true as const };
    },
  );

  serve(app, contracts['auth.sessions'], { preHandler: requireAuth }, async (request) => {
    const user = currentUser(request);
    // `requireAuth` passed, so a cookie is present.
    const token = sessionToken(request)!;

    return { sessions: await listSessions(db, user.id, token) };
  });

  serve(
    app,
    contracts['auth.revokeSessions'],
    { preHandler: [requireAuth, profileLimit] },
    async (request) => {
      const user = currentUser(request);
      const token = sessionToken(request)!;

      const revoked = await revokeOtherSessions(db, user.id, token);
      // Nothing signed out, nothing to record.
      if (revoked > 0) {
        await recordAccountEventSafely(user.id, 'auth.sessions_revoked', {
          requestId: request.id,
          payload: { count: revoked },
        });
      }
      return { revoked };
    },
  );

  serve(
    app,
    contracts['auth.revokeSession'],
    { preHandler: [requireAuth, profileLimit] },
    async (request, { params }) => {
      const user = currentUser(request);
      const token = sessionToken(request)!;
      const ended = await revokeSessionById(db, user.id, params.sessionId, token);
      if (!ended) throw ApiError.notFound('No such session');
      await recordAccountEventSafely(user.id, 'auth.session_revoked', {
        requestId: request.id,
        payload: { browser: describeBrowser(ended.userAgent) },
      });
      return { ok: true as const };
    },
  );
}
