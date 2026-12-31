import { z } from 'zod';
import { ORGANIZATION_TEMPLATES } from '../organization.ts';
import { workspaceParams } from './common.ts';
import { contract } from './contract.ts';

/**
 * Organization mode (O8): an admin's one switch, "This is a student
 * organization", and the two templates it may start from.
 */

const applied = z.object({
  template: z.enum(ORGANIZATION_TEMPLATES),
  seatsAdded: z.number().int(),
  datesAdded: z.number().int(),
  quorumSet: z.boolean(),
});

export const organizationContracts = {
  'organization.set': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/organization',
    summary:
      'Turn organization mode on or off (workspace:update; never an agent). On offers seats and their binders, handovers, motions and votes, minutes and the organization calendar together, and turns the Social extras pack off unless an owner already chose. With a template (on only), adds its seats, each with a binder, its yearly dates and its quorum, skipping any already there by name. Off hides them and deletes nothing.',
    params: workspaceParams,
    body: z.object({
      on: z.boolean(),
      template: z.enum(ORGANIZATION_TEMPLATES).optional(),
    }),
    response: z.object({
      organizationMode: z.boolean(),
      /** What the template added, when one was asked for. */
      applied: applied.nullable(),
    }),
  }),
  'organization.proxies': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/organization/proxies',
    summary:
      'Allow proxies, or stop allowing them (workspace:update; never an agent; organization mode only). Allowed, the holder of a voting seat may appoint another holder to cast the seat’s vote at a meeting they cannot attend. Off by default; turning it off stops new appointments and proxy votes, and takes back no vote already cast.',
    params: workspaceParams,
    body: z.object({ allow: z.boolean() }),
    response: z.object({ allowProxies: z.boolean() }),
  }),
};
