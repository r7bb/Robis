import { z } from 'zod';
import { contract } from './contract.ts';

/**
 * The public status page: open to anyone, signed in or not, and holding
 * nothing about anyone. Each service's state now and its uptime per day.
 */

const component = z.object({
  component: z.enum(['api', 'realtime', 'worker']),
  up: z.boolean(),
  uptime: z.number().min(0).max(1).nullable(),
  days: z.array(z.object({ day: z.iso.date(), uptime: z.number().min(0).max(1).nullable() })),
});

export const statusContracts = {
  'status.get': contract({
    method: 'GET',
    path: '/status',
    summary:
      'Whether each part of Robis is up now, and how much of each of the last 90 days (UTC) it was, from a beat each service writes a minute. Public; nothing about anyone.',
    response: z.object({ checkedAt: z.iso.datetime(), components: z.array(component) }),
  }),
};
