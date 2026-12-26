import { z } from 'zod';
import { withoutHiddenMarks } from '../hidden-marks.ts';
import { dueDateSchema, uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Milestones: named points a board's work is heading for, such as Beta or
 * Launch, each with a day it is aimed at if wanted and how far along its
 * issues are. Anyone who may read the board reads them; anyone who may edit
 * its issues adds, renames, moves and orders them, and puts issues under
 * them; whoever made one, or may manage the board, deletes it, leaving its
 * issues on the board in no milestone. Ids in paths stay plain strings: one
 * that is not here is a 404.
 */

/** The most milestones one board keeps. */
export const MILESTONES_PER_BOARD = 50;

/** The longest a milestone's name may be. */
export const MILESTONE_NAME_MAX = 80;

/** A name, trimmed and without hidden marks; one that is nothing but those is blank. */
const milestoneName = z
  .string()
  .trim()
  .min(1, 'Name the milestone')
  .max(MILESTONE_NAME_MAX, `Keep it to ${MILESTONE_NAME_MAX} characters`)
  .transform((text) => withoutHiddenMarks(text).trim())
  .pipe(z.string().min(1, 'Name the milestone'));

const milestone = z.object({
  id: uuid,
  projectId: uuid,
  name: z.string(),
  /** The day it is aimed at, `2027-03-31`, or null for none. */
  targetOn: z.string().nullable(),
  /** Its place in the board's order, lowest first. */
  position: z.number().int(),
  /** Its issues, the cancelled left out, as a cycle counts them. */
  total: z.number().int().nonnegative(),
  /** Of those, the done. */
  done: z.number().int().nonnegative(),
  /** Of those, the rest: not done yet. */
  open: z.number().int().nonnegative(),
  /** Done of all as a whole percentage; 0 with nothing to do. */
  doneShare: z.number().int().min(0).max(100),
  createdAt: timestamp,
  updatedAt: timestamp,
});

const projectParams = workspaceParams.extend({ projectId: z.string() });
const milestoneParams = workspaceParams.extend({ milestoneId: z.string() });

export const milestoneContracts = {
  'milestones.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects/:projectId/milestones',
    summary:
      'A board’s milestones, in its order, each with how many of its issues are done out of all (the cancelled left out).',
    params: projectParams,
    response: z.object({ milestones: z.array(milestone) }),
  }),
  'milestones.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/milestones',
    summary: 'Add a milestone to a board, last in its order: a name and, if wanted, its day.',
    params: projectParams,
    body: z.object({
      name: milestoneName,
      targetOn: dueDateSchema.nullable().optional(),
    }),
    status: 201,
    response: z.object({ milestone }),
  }),
  'milestones.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/milestones/:milestoneId',
    summary: 'Rename a milestone, or move or clear the day it is aimed at.',
    params: milestoneParams,
    body: z
      .object({ name: milestoneName, targetOn: dueDateSchema.nullable() })
      .partial()
      .refine((v) => Object.keys(v).length > 0, 'No fields to update'),
    response: z.object({ milestone }),
  }),
  'milestones.reorder': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/projects/:projectId/milestones/order',
    summary:
      'Put a board’s milestones in a new order: every one of them, each once, first to last.',
    params: projectParams,
    body: z.object({
      milestoneIds: z
        .array(uuid)
        .max(MILESTONES_PER_BOARD)
        .refine((ids) => new Set(ids).size === ids.length, 'Name each milestone once'),
    }),
    response: z.object({ milestones: z.array(milestone) }),
  }),
  'milestones.remove': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/milestones/:milestoneId',
    summary: 'Delete a milestone; its issues stay on the board, in no milestone.',
    params: milestoneParams,
    status: 204,
    response: null,
  }),
} as const;
