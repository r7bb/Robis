import {
  type Database,
  MAIL_TOKEN_EXPIRY_JOB,
  personalAccessTokens,
  queueTokenExpiryMail,
  type TokenExpiryMailPayload,
  users,
} from '@robis/database';
import { type Mailer, mailLocaleOf, tokenExpiryMail } from '@robis/mailer';
import { and, eq, gt, inArray, isNotNull, isNull, lte } from 'drizzle-orm';
import type { Handlers } from './runner.ts';

/**
 * A personal access token that stops within the week: its owner is told
 * once, by email, so a script that still uses it can be given a new one in
 * time. Each token is marked as it is queued, in one transaction, so a scan
 * that runs twice tells nobody twice. The mail reads the token again when
 * it is sent, and says nothing if it was revoked or has stopped since, or
 * if the address was never confirmed.
 */

/** The hourly job that looks for tokens about to stop. */
export const TOKEN_EXPIRY_JOB = 'tokens.expiry';
/** How long before a token stops its owner hears of it. */
export const TOKEN_EXPIRY_WARN_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export async function runTokenExpiryScan(db: Database, now: Date = new Date()) {
  const soon = new Date(now.getTime() + TOKEN_EXPIRY_WARN_DAYS * DAY_MS);
  await db.transaction(async (tx) => {
    // Only owners who can be told: a token of an unconfirmed address stays
    // unmarked, so it is told on a later scan once the address is confirmed.
    const reachable = tx
      .select({ id: users.id })
      .from(users)
      .where(and(isNotNull(users.emailVerifiedAt), isNull(users.deletedAt)));
    const warned = await tx
      .update(personalAccessTokens)
      .set({ expiryWarnedAt: now })
      .where(
        and(
          isNull(personalAccessTokens.revokedAt),
          isNull(personalAccessTokens.expiryWarnedAt),
          gt(personalAccessTokens.expiresAt, now),
          lte(personalAccessTokens.expiresAt, soon),
          inArray(personalAccessTokens.userId, reachable),
        ),
      )
      .returning({ id: personalAccessTokens.id });
    for (const token of warned) await queueTokenExpiryMail(tx, token.id);
  });
}

export function tokenExpiryMailHandlers(deps: { mailer: Mailer; webOrigin: string }): Handlers {
  const { mailer, webOrigin } = deps;
  return {
    [MAIL_TOKEN_EXPIRY_JOB]: async (payload, { db }) => {
      const { tokenId } = payload as TokenExpiryMailPayload;
      const [row] = await db
        .select({
          name: personalAccessTokens.name,
          expiresAt: personalAccessTokens.expiresAt,
          email: users.email,
          verifiedAt: users.emailVerifiedAt,
          locale: users.locale,
        })
        .from(personalAccessTokens)
        .innerJoin(users, eq(users.id, personalAccessTokens.userId))
        .where(
          and(
            eq(personalAccessTokens.id, tokenId),
            isNull(personalAccessTokens.revokedAt),
            gt(personalAccessTokens.expiresAt, new Date()),
            isNull(users.deletedAt),
          ),
        )
        .limit(1);
      // Only to a confirmed address: this is a reminder, not a sign-in.
      if (!row?.expiresAt || !row.verifiedAt) return;
      await mailer.send(
        tokenExpiryMail(
          row.email,
          { name: row.name, expiresAt: row.expiresAt },
          `${webOrigin}/account`,
          mailLocaleOf(row.locale),
        ),
      );
    },
  };
}
