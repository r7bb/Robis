import { z } from 'zod';
import {
  DASHBOARD_NAME_MAX,
  dashboardWidgetSchema,
  dashboardWidgetsSchema,
} from '../dashboards.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Dashboards: Insights views pinned in an order of someone's own. Kept for
 * whoever made one, or shared with the workspace. Anyone who may read
 * Insights makes their own; whoever made one changes and deletes it, and an
 * admin may change a shared one. Ids in paths stay plain strings, so a
 * malformed one is the same 404 as one that is gone or not yours to see.
 */

const dashboardParams = workspaceParams.extend({ dashboardId: z.string() });

const name = z.string().trim().min(1, 'Name the dashboard').max(DASHBOARD_NAME_MAX);

const dashboard = z.object({
  id: uuid,
  name: z.string(),
  /** Seen by everyone in the workspace, not only whoever made it. */
  shared: z.boolean(),
  /** Whoever made it; null once their account is gone. */
  ownerId: uuid.nullable(),
  /** Their name now; null once their account is gone. */
  ownerName: z.string().nullable(),
  /** Whether the reader made it. */
  mine: z.boolean(),
  /** Whether the reader may rename, rearrange, share or delete it. */
  canChange: z.boolean(),
  widgets: z.array(dashboardWidgetSchema),
  createdAt: timestamp,
  updatedAt: timestamp,
});

export const dashboardContracts = {
  'dashboards.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/dashboards',
    summary: 'Your dashboards and those shared with the workspace, by name.',
    params: workspaceParams,
    response: z.object({ dashboards: z.array(dashboard) }),
  }),
  'dashboards.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/dashboards/:dashboardId',
    summary: 'One dashboard: yours, or one shared with the workspace.',
    params: dashboardParams,
    response: z.object({ dashboard }),
  }),
  'dashboards.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/dashboards',
    summary: 'Make a dashboard, kept for you unless shared, with the views to start with.',
    params: workspaceParams,
    body: z.object({
      name,
      shared: z.boolean().default(false),
      widgets: dashboardWidgetsSchema.default([]),
    }),
    status: 201,
    response: z.object({ dashboard }),
  }),
  'dashboards.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/dashboards/:dashboardId',
    summary:
      'Rename a dashboard, share it or keep it to yourself, or change its views and their order.',
    params: dashboardParams,
    body: z
      .object({ name, shared: z.boolean(), widgets: dashboardWidgetsSchema })
      .partial()
      .refine((v) => Object.keys(v).length > 0, { message: 'No fields to update' }),
    response: z.object({ dashboard }),
  }),
  'dashboards.delete': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/dashboards/:dashboardId',
    summary: 'Delete a dashboard; the views it showed stay on Insights.',
    params: dashboardParams,
    status: 204,
    response: null,
  }),
} as const;
