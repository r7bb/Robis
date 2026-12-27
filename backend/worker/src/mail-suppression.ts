import { AsyncLocalStorage } from 'node:async_hooks';
import { type Database, isMailSuppressed } from '@robis/database';
import { isUndeliverable, type Mailer } from '@robis/mailer';
import { log } from '@robis/telemetry/log';
import type { Handlers } from './runner.ts';

/**
 * No mail to an address the provider said bounced for good or was marked
 * as spam (`mail-suppressions.ts` in the database package).
 *
 * Every mail job goes through `sendingAs`, which notes the job's kind and
 * its database for the length of the job, and every message through
 * `suppressingMailer`, which looks the recipient up there first: one
 * indexed read per message. A stopped address is skipped and the job ends
 * as done, not failed, since sending again would change nothing. The log
 * line names the kind of mail, never the address.
 */

type Sending = { kind: string; db: Database };

const sending = new AsyncLocalStorage<Sending>();

/** Each handler, run with its kind and database at hand for the mailer. */
export function sendingAs(handlers: Handlers): Handlers {
  return Object.fromEntries(
    Object.entries(handlers).map(([kind, handler]) => [
      kind,
      (payload: unknown, context: { db: Database }) =>
        sending.run({ kind, db: context.db }, () => handler(payload, context)),
    ]),
  ) as Handlers;
}

/** The mailer, skipping any recipient whose address is stopped. */
export function suppressingMailer(inner: Mailer): Mailer {
  return {
    async send(mail) {
      // Nothing sent there can arrive anyway: no need to look.
      if (isUndeliverable(mail.to)) return inner.send(mail);
      const job = sending.getStore();
      // Only reachable by composing the handlers without `sendingAs`: loud,
      // so a send can never skip the check unnoticed.
      if (!job) throw new Error('mail sent outside a mail job: the stop list was not checked');
      if (await isMailSuppressed(job.db, mail.to)) {
        log.info('mail: not sent, the address is suppressed', { kind: job.kind });
        return;
      }
      await inner.send(mail);
    },
  };
}
