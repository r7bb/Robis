import { z } from 'zod';
import { uuid } from '../schemas.ts';
import { contract } from './contract.ts';

/**
 * Asking for an invite code, while sign-up needs one: anyone may ask from
 * the sign-up page with an address and, if they like, a line about
 * themselves; the server's operators read the requests and write back to
 * the ones they want with a code. The answer to an ask is the same whether
 * the address was new, already waiting or turned away as a bot, so the
 * form cannot be used to learn who has asked.
 */

/** The longest line about yourself: enough to say who you are and what for. */
export const INVITE_NOTE_MAX = 280;

/**
 * One line of plain text: no control or formatting characters, nothing
 * that could make it read as something else when an operator sees it.
 */
const ONE_LINE = /^[^\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]*$/u;

const askBody = z.strictObject({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  note: z
    .string()
    .trim()
    .max(INVITE_NOTE_MAX)
    .regex(ONE_LINE, 'a note is one line of text')
    .optional(),
  /**
   * Left empty by people: the form hides it from them and from screen
   * readers. A bot that fills every field fills it too, and its ask is
   * dropped while the answer reads the same.
   */
  // No length limit of its own: a bot that writes a lot here should get the
  // same answer as one that writes a little (the body limit still applies).
  website: z.string().optional(),
});

const inviteRequest = z.object({
  id: uuid,
  email: z.string(),
  note: z.string().nullable(),
  createdAt: z.string(),
});

export type InviteRequest = z.infer<typeof inviteRequest>;

export const inviteRequestContracts = {
  'invites.ask': contract({
    method: 'POST',
    path: '/public/invite-requests',
    summary:
      'Ask for an invite code without an account: an address and, optionally, a line about yourself. Always 202 with the same answer, asked before or not.',
    body: askBody,
    status: 202,
    response: z.object({ ok: z.literal(true) }),
  }),
  'invites.requests': contract({
    method: 'GET',
    path: '/invite-requests',
    summary:
      'The invite requests waiting, newest first, for the server’s operators only (HEALTH_OPERATORS); 403 for anyone else.',
    response: z.object({ requests: z.array(inviteRequest) }),
  }),
  'invites.removeRequest': contract({
    method: 'DELETE',
    path: '/invite-requests/:requestId',
    summary:
      'Remove an invite request once it is answered or turned down, for the server’s operators only.',
    params: z.object({ requestId: uuid }),
    status: 204,
    response: null,
  }),
} as const;
