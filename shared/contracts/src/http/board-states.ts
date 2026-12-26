import { z } from 'zod';
import { BOARD_STATE_NAME_MAX, BOARD_STATES_MAX } from '../board-states.ts';
import { ISSUE_STATUSES, LABEL_COLOURS } from '../domain.ts';
import { withoutHiddenMarks } from '../hidden-marks.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * A board's own statuses (board-states.ts): each inside one of the usual
 * five, which it never leaves. Anyone who may read the board reads them;
 * whoever may set the board's rules adds, renames, recolours, orders and
 * deletes them. Deleting one puts its issues in their category's own
 * status. Ids in paths stay plain strings: one that is not here is a 404.
 */

/** A name, trimmed and without hidden marks; one that is nothing but those is blank. */
const stateName = z
  .string()
  .trim()
  .min(1, 'Name the status')
  .max(BOARD_STATE_NAME_MAX, `Keep it to ${BOARD_STATE_NAME_MAX} characters`)
  .transform((text) => withoutHiddenMarks(text).trim())
  .pipe(z.string().min(1, 'Name the status'));

const boardState = z.object({
  id: uuid,
  projectId: uuid,
  /** Which of the five it is a kind of; set when it is made, never changed. */
  category: z.enum(ISSUE_STATUSES),
  name: z.string(),
  colour: z.enum(LABEL_COLOURS),
  /** Its place among its category's, lowest first. */
  position: z.number().int(),
  /** How many of the board's issues are in it now. */
  issues: z.number().int().nonnegative().default(0),
  createdAt: timestamp,
});

const projectParams = workspaceParams.extend({ projectId: z.string() });
const stateParams = workspaceParams.extend({ stateId: z.string() });

export const boardStateContracts = {
  'boardStates.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects/:projectId/states',
    summary:
      'A board’s own statuses, by category and then their order, each with how many issues are in it.',
    params: projectParams,
    response: z.object({ states: z.array(boardState) }),
  }),
  'boardStates.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/states',
    summary: `Add a status of the board’s own inside one of the five, last among that one’s; names are unique on a board whatever their case, at most ${BOARD_STATES_MAX} a board.`,
    params: projectParams,
    body: z.object({
      category: z.enum(ISSUE_STATUSES),
      name: stateName,
      colour: z.enum(LABEL_COLOURS),
    }),
    status: 201,
    response: z.object({ state: boardState }),
  }),
  'boardStates.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/states/:stateId',
    summary: 'Rename or recolour one of a board’s own statuses; its category stays.',
    params: stateParams,
    body: z
      .object({ name: stateName, colour: z.enum(LABEL_COLOURS) })
      .partial()
      .refine((v) => Object.keys(v).length > 0, 'No fields to update'),
    response: z.object({ state: boardState }),
  }),
  'boardStates.reorder': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/projects/:projectId/states/order',
    summary:
      'Put one category’s statuses of the board’s own in a new order: every one of them, each once, first to last.',
    params: projectParams,
    body: z.object({
      category: z.enum(ISSUE_STATUSES),
      stateIds: z
        .array(uuid)
        .max(BOARD_STATES_MAX)
        .refine((ids) => new Set(ids).size === ids.length, 'Name each status once'),
    }),
    response: z.object({ states: z.array(boardState) }),
  }),
  'boardStates.remove': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/states/:stateId',
    summary:
      'Delete one of a board’s own statuses; its issues stay in its category, in the category’s own status.',
    params: stateParams,
    status: 204,
    response: null,
  }),
} as const;
