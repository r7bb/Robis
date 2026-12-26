import {
  addressTakenByOther,
  changeStillWaiting,
  EMAIL_CHANGE_UNDO,
  emailChangeSubject,
  issueAuthToken,
  issueEmailChangeToken,
  ttlMinutesFor,
} from '@robis/auth';
import {
  type EmailChangeMailPayload,
  type Executor,
  MAIL_EMAIL_CHANGE_JOB,
  users,
} from '@robis/database';
import {
  emailChangeLinkMail,
  emailChangeTakenMail,
  emailChangeWarningMail,
  linkFor,
  type Mailer,
  type MailLocale,
  mailLocaleOf,
} from '@robis/mailer';
import { and, eq, isNotNull } from 'drizzle-orm';
import type { Handlers } from './runner.ts';

/**
 * The language of the confirmed account that already has an address, for
 * the note that tells its owner nothing changed; English when none has.
 */
async function holderLocale(db: Executor, address: string): Promise<MailLocale> {
  const [holder] = await db
    .select({ locale: users.locale })
    .from(users)
    .where(and(eq(users.email, address), isNotNull(users.emailVerifiedAt)))
    .limit(1);
  return mailLocaleOf(holder?.locale);
}

/**
 * A move to a new email address: the old address is warned first, with a
 * "not me" link, and only then is the link that makes the move issued and
 * sent to the new one, so a change can never be confirmed before the
 * warning has gone. A retry after the warning went may send it twice; that
 * is the safer way round.
 *
 * The job names the request, not the address: one stopped or replaced since
 * sends nothing. An address that already has an account gets a note and no
 * link. The warning goes only to a confirmed address, as every account mail
 * with a "not me" link does. Both the warning and the link are in the
 * account's language: the person who asked chose the new address for
 * themselves. The note goes in its own account's.
 */
export function emailChangeMailHandlers(deps: { mailer: Mailer; webOrigin: string }): Handlers {
  const { mailer, webOrigin } = deps;
  return {
    [MAIL_EMAIL_CHANGE_JOB]: async (payload, { db }) => {
      const job = payload as EmailChangeMailPayload;
      const [user] = await db
        .select({
          email: users.email,
          pendingEmail: users.pendingEmail,
          pendingEmailAt: users.pendingEmailAt,
          verifiedAt: users.emailVerifiedAt,
          deletedAt: users.deletedAt,
          locale: users.locale,
        })
        .from(users)
        .where(eq(users.id, job.userId))
        .limit(1);
      const askedAt = user?.pendingEmailAt;
      const newAddress = user?.pendingEmail;
      if (!user || user.deletedAt || !newAddress || !askedAt) return;
      if (emailChangeSubject(askedAt) !== job.askedAt || !changeStillWaiting(askedAt)) return;
      const locale = mailLocaleOf(user.locale);

      if (user.verifiedAt) {
        // Marked as this warning's: only its link may put the old address back.
        const { token } = await issueAuthToken(
          db,
          job.userId,
          'not_me',
          new Date(),
          EMAIL_CHANGE_UNDO,
        );
        await mailer.send(
          emailChangeWarningMail(
            user.email,
            { newAddress, at: askedAt },
            linkFor(webOrigin, '/not-me', token),
            ttlMinutesFor('not_me'),
            locale,
          ),
        );
      }

      if (await addressTakenByOther(db, newAddress, job.userId)) {
        await mailer.send(
          emailChangeTakenMail(
            newAddress,
            `${webOrigin}/login`,
            await holderLocale(db, newAddress),
          ),
        );
        return;
      }
      const { token } = await issueEmailChangeToken(db, job.userId, askedAt);
      await mailer.send(
        emailChangeLinkMail(
          newAddress,
          linkFor(webOrigin, '/change-email', token),
          ttlMinutesFor('email_change'),
          locale,
        ),
      );
    },
  };
}
