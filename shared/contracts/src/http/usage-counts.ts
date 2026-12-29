import { z } from 'zod';
import { USAGE_FEATURES } from '../usage-counts.ts';
import { workspaceParams } from './common.ts';
import { contract } from './contract.ts';

/**
 * Honest usage counts (X5), the owner's side: the switch, and this
 * workspace's own counts. Below ten a count has no number, only
 * `fewerThanTen`; none and nine read the same.
 */

const featureUsage = z.object({
  feature: z.enum(USAGE_FEATURES),
  /** Null below ten. */
  count: z.number().int().nullable(),
  fewerThanTen: z.boolean(),
});

export const usageCountContracts = {
  'workspaces.usageCounts': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/usage-counts',
    summary:
      'Whether this workspace shares feature usage counts, and, while it does, its counts per feature over the last 30 days; a count below ten shows only as fewer than ten. Owners only.',
    params: workspaceParams,
    response: z.object({
      optedIn: z.boolean(),
      from: z.iso.date(),
      to: z.iso.date(),
      /** Every counted feature, in order; empty while the workspace does not share. */
      features: z.array(featureUsage),
    }),
  }),
  'workspaces.setUsageCounts': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/usage-counts',
    summary:
      'Turn feature usage counts on or off; owners only. On counts which features are used, per day, with no content and nothing about anyone; off stops at once and deletes every count kept for this workspace.',
    params: workspaceParams,
    body: z.object({ enabled: z.boolean() }),
    response: z.object({ optedIn: z.boolean() }),
  }),
};
