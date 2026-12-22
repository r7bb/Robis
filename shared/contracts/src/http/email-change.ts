import { z } from 'zod';
import { contract } from './contract.ts';

/**
 * Moving your account to a new email address: asked for with your password,
 * made by the link mailed to the new address, and stoppable until then.
 */
export const emailChangeContracts = {
  'auth.changeEmail': contract({
    method: 'POST',
    path: '/auth/me/email',
    summary:
      'Ask to move your account to a new email address, with your password. A link goes to the new address and a warning to the old one; you sign in with the old one until the link is opened.',
    body: z
      .object({
        // Trimmed and lowercased before it is checked, as at sign-up.
        email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
        password: z.string().min(1, 'Enter your password to confirm').max(1024),
      })
      .strict(),
    response: z.object({ pendingEmail: z.string() }),
  }),
  'auth.cancelEmailChange': contract({
    method: 'DELETE',
    path: '/auth/me/email',
    summary: 'Stop a change of email address still waiting for its link.',
    response: z.object({ ok: z.literal(true) }),
  }),
  'auth.confirmEmailChange': contract({
    method: 'POST',
    path: '/auth/email/change',
    summary:
      'Confirm a new email address from the link mailed to it. From then on you sign in with it.',
    body: z.object({ token: z.string().min(1).max(500) }).strict(),
    response: z.object({ ok: z.literal(true), email: z.string() }),
  }),
};
