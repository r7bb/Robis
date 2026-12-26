import { issueAuthToken, ttlMinutesFor } from '@robis/auth';
import { type AccountChangeMailPayload, MAIL_ACCOUNT_CHANGE_JOB, users } from '@robis/database';
import {
  accountChangeMail,
  isMailedAccountChange,
  linkFor,
  type Mailer,
  mailLocaleOf,
} from '@robis/mailer';
import { eq } from 'drizzle-orm';
import type { Handlers } from './runner.ts';

/**
 * A change to how an account signs in, told to its owner (the trail queues
 * it as the change is recorded): what changed and when, with a link that
 * undoes every way in if it was not them. Only to a confirmed address:
 * otherwise anyone could sign up with a stranger's address and fill their
 * inbox by making and revoking tokens, and hand them a link to this account.
 */
export function accountChangeMailHandlers(deps: { mailer: Mailer; webOrigin: string }): Handlers {
  const { mailer, webOrigin } = deps;
  return {
    [MAIL_ACCOUNT_CHANGE_JOB]: async (payload, { db }) => {
      const change = payload as AccountChangeMailPayload;
      if (!isMailedAccountChange(change.change)) return;
      const [user] = await db
        .select({
          email: users.email,
          deletedAt: users.deletedAt,
          verifiedAt: users.emailVerifiedAt,
          locale: users.locale,
        })
        .from(users)
        .where(eq(users.id, change.userId))
        .limit(1);
      // Gone since, or never shown to be theirs: no one to tell.
      if (!user || user.deletedAt || !user.verifiedAt) return;

      const { token } = await issueAuthToken(db, change.userId, 'not_me');
      await mailer.send(
        accountChangeMail(
          user.email,
          { change: change.change, at: new Date(change.at), name: change.name },
          linkFor(webOrigin, '/not-me', token),
          ttlMinutesFor('not_me'),
          mailLocaleOf(user.locale),
        ),
      );
    },
  };
}
