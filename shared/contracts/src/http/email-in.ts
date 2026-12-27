import { z } from 'zod';
import { EMAIL_DOMAIN_MAX } from '../email-in.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Email in (see `email-in.ts`): a workspace admin enters the domain their
 * Cloudflare Email Routing serves once, then turns a board's address on.
 * The signing secret the Worker signs each mail with is shown only when it
 * is made: on first turning it on, and on "New address". Ids in paths stay
 * plain strings: one that is not here is a 404.
 */

const projectParams = workspaceParams.extend({ projectId: z.string() });

/** A board's address as its admins see it. */
const inbox = z.object({
  enabled: z.boolean(),
  /** The part before the @: the board's name, a hyphen and a random part. */
  localPart: z.string(),
  /** The whole address, or null until the workspace has a domain. */
  address: z.string().nullable(),
  /** Where the Worker posts this board's mail, relative to the site: its token is a secret. */
  hookPath: z.string(),
  createdAt: timestamp,
});

const inboxAnswer = z.object({ inbox, domain: z.string().nullable() });
/** With the signing secret, shown this once; null when it was made before and is kept. */
const madeAnswer = inboxAnswer.extend({ secret: z.string().nullable() });

export const emailInContracts = {
  'emailIn.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects/:projectId/email-in',
    summary:
      "A board's email address, for workspace admins: whether it is on, the address and where the Worker posts its mail, or null before it was first turned on; and the workspace's domain. Never the signing secret.",
    params: projectParams,
    response: z.object({ inbox: inbox.nullable(), domain: z.string().nullable() }),
  }),
  'emailIn.enable': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/email-in/enable',
    summary:
      "Turn the board's email address on. The first time makes the address and the signing secret, shown once; after that, the address and secret it had work again.",
    params: projectParams,
    body: z.object({}),
    response: madeAnswer,
  }),
  'emailIn.disable': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/email-in/disable',
    summary: "Turn the board's email address off: mail sent to it is refused until it is on again.",
    params: projectParams,
    body: z.object({}),
    response: inboxAnswer,
  }),
  'emailIn.rotate': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/email-in/rotate',
    summary:
      'Give the board a new address, hook and signing secret, shown once. The old ones stop working at once.',
    params: projectParams,
    body: z.object({}),
    response: madeAnswer,
  }),
  'emailIn.setDomain': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/email-in-domain',
    summary:
      "The domain the workspace's boards take mail at, as its Cloudflare Email Routing serves it, or null to clear it. Every board's address changes with it.",
    params: workspaceParams,
    body: z.object({
      domain: z
        .string()
        .max(EMAIL_DOMAIN_MAX * 2)
        .nullable(),
    }),
    response: z.object({ domain: z.string().nullable() }),
  }),
} as const;
