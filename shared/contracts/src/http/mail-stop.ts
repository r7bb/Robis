import { z } from 'zod';
import { MAIL_STOP_REASONS } from '../mail-stops.ts';
import { contract, timestamp } from './contract.ts';

/** Why mail to your address stopped, and since when. */
const mailStopSchema = z.object({
  reason: z.enum(MAIL_STOP_REASONS),
  since: timestamp,
});

/**
 * Mail Robis stopped sending to your own confirmed address, because the
 * mail provider said it could not be delivered or was marked as spam, and
 * sending it again. Only ever about the signed-in person's own address,
 * never one named in a request.
 */
export const mailStopContracts = {
  'auth.mailStop': contract({
    method: 'GET',
    path: '/auth/me/mail-stop',
    summary:
      'Whether Robis stopped mailing your confirmed address after a bounce or a spam complaint, and since when.',
    response: z.object({ stopped: mailStopSchema.nullable() }),
  }),
  'auth.resumeMail': contract({
    method: 'DELETE',
    path: '/auth/me/mail-stop',
    summary:
      'Send mail to your confirmed address again, after Robis stopped because of a bounce or a spam complaint.',
    response: z.object({ ok: z.literal(true), resumed: z.boolean() }),
  }),
};
