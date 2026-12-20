import { z } from 'zod';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract } from './contract.ts';

/** Ids stay plain strings: one that is not a board is a 404, not a 400. */
const boardParams = workspaceParams.extend({ projectId: z.string() });
const watching = z.object({ watching: z.boolean() });

/** Watching a board, to hear of each issue that arrives on it; yours alone. */
export const boardWatchContracts = {
  'projects.watching': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects/:projectId/watch',
    summary: 'Whether you watch this board: told of each issue that arrives on it.',
    params: boardParams,
    response: watching,
  }),
  'projects.watch': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/projects/:projectId/watch',
    summary:
      'Watch a board: be told of each issue filed straight onto it or accepted from its triage.',
    params: boardParams,
    response: watching,
  }),
  'boardWatches.list': contract({
    method: 'GET',
    path: '/me/board-watches',
    summary:
      'The boards you watch, in every workspace you are still in, by workspace then board name; archived boards are left out.',
    response: z.object({
      boards: z.array(
        z.object({
          workspaceId: uuid,
          workspaceName: z.string(),
          projectId: uuid,
          key: z.string(),
          name: z.string(),
        }),
      ),
    }),
  }),
  'projects.unwatch': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/projects/:projectId/watch',
    summary: 'Stop watching a board.',
    params: boardParams,
    response: watching,
  }),
};
