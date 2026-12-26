import { z } from 'zod';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';
import { PROJECT_UPDATE_HEALTH } from './project-updates.ts';

/**
 * Board dependencies: a board waiting on another board in the same
 * workspace, as "Website relaunch waits on Brand refresh". Read by anyone
 * who may read the boards; added and removed by anyone who may change a
 * board. A link that would close a loop is refused. Ids in paths stay plain
 * strings: one that is not here is a 404.
 */

/** The most boards one board waits on. */
export const BOARD_DEPENDENCIES_MAX = 20;

/** A board on the other end of a link, with what the page needs to say how it is going. */
const linkedBoard = z.object({
  id: uuid,
  key: z.string(),
  name: z.string(),
  archived: z.boolean(),
  /** Its issues on the board, out of triage. */
  totalIssues: z.number().int().nonnegative(),
  /** Of those, the ones neither done nor cancelled. */
  openIssues: z.number().int().nonnegative(),
  /** Its latest written update's health from the last thirty days; null when there is none. */
  health: z.enum(PROJECT_UPDATE_HEALTH).nullable(),
  healthAt: timestamp.nullable(),
  /** The latest day of its milestones not yet reached, `2027-03-31`; null with none. */
  lastOn: z.string().nullable(),
  /** The earliest day of its milestones with work still open; null with none. */
  firstOpenOn: z.string().nullable(),
});

const dependencies = z.object({
  /** The earliest day of this board's own milestones not yet reached; null with none. */
  nextOn: z.string().nullable(),
  /** The boards this one waits on, by name. */
  waitsOn: z.array(linkedBoard),
  /** The boards waiting on this one, by name. */
  holdingUp: z.array(linkedBoard),
});

const projectParams = workspaceParams.extend({ projectId: z.string() });

export const boardDependencyContracts = {
  'boardDependencies.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects/:projectId/dependencies',
    summary:
      'The boards this board waits on and the boards waiting on it, each with its open issues, latest health and milestone days, and this board’s next milestone day.',
    params: projectParams,
    response: dependencies,
  }),
  'boardDependencies.add': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/dependencies',
    summary:
      'Have this board wait on another board in the workspace. Adding it again changes nothing; a board never waits on itself, and a link that would make a loop is refused.',
    params: projectParams,
    body: z.object({ blockerId: uuid }),
    status: 201,
    response: dependencies,
  }),
  'boardDependencies.remove': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/projects/:projectId/dependencies/:otherId',
    summary:
      'Remove the link between this board and another, whichever of the two waits on the other.',
    params: projectParams.extend({ otherId: z.string() }),
    response: dependencies,
  }),
} as const;
