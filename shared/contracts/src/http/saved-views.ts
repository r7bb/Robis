import { z } from 'zod';
import { boardLayoutSchema, isLaidOut } from '../board-layout.ts';
import { boardFilterSchema, uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Saved views (C1): a board filter with a name, and the layout it was kept
 * in (table or timeline, order, grouping), per project and shared with
 * everyone in the workspace. Ids in paths stay plain strings, so a
 * malformed one is the same 404 as one that is gone.
 */

/** How many views one project keeps; past this, delete one first. */
export const SAVED_VIEWS_PER_PROJECT = 50;

const projectParams = workspaceParams.extend({ projectId: z.string() });

const savedView = z.object({
  id: uuid,
  projectId: uuid,
  name: z.string(),
  filter: boardFilterSchema,
  /** The layout it opens in; empty for the plain board in hand order. */
  layout: boardLayoutSchema,
  createdBy: uuid.nullable(),
  createdAt: timestamp,
});

export const savedViewContracts = {
  'savedViews.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects/:projectId/views',
    summary: "A project's saved board views, by name.",
    params: projectParams,
    response: z.object({ views: z.array(savedView) }),
  }),
  'savedViews.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/views',
    summary:
      'Name and keep a board filter and layout; names are unique in a project whatever their case, and so are filter and layout together.',
    params: projectParams,
    body: z
      .object({
        name: z.string().trim().min(1, 'Name the view').max(60),
        filter: boardFilterSchema,
        layout: boardLayoutSchema.default({}),
      })
      // The plain board, nothing narrowed and nothing laid out, needs no name.
      .refine(
        (body) =>
          Object.values(body.filter).some((value) => value !== undefined) || isLaidOut(body.layout),
        { message: 'Pick a filter or a layout to save', path: ['filter'] },
      ),
    status: 201,
    response: z.object({ view: savedView }),
  }),
  'savedViews.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/views/:viewId',
    summary: 'Rename a saved view; names stay unique in its project whatever their case.',
    params: workspaceParams.extend({ viewId: z.string() }),
    body: z.object({ name: z.string().trim().min(1, 'Name the view').max(60) }),
    response: z.object({ view: savedView }),
  }),
  'savedViews.delete': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/views/:viewId',
    summary: 'Delete a saved view.',
    params: workspaceParams.extend({ viewId: z.string() }),
    status: 204,
    response: null,
  }),
};
