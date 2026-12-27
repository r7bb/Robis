import { z } from 'zod';
import { CYCLES_AHEAD_DEFAULT } from '../auto-cycles.ts';
import { ESTIMATE_SCALES } from '../estimate-scale.ts';
import { resolveTargetsSchema } from '../resolve-target.ts';
import { createProjectSchema, updateProjectSchema, uuid, wipLimitsSchema } from '../schemas.ts';
import { contract, timestamp } from './contract.ts';

const workspaceParams = z.object({ workspaceId: uuid });

/**
 * The project id stays a plain string: one that is not a project, however
 * malformed, is the same 404 as one that is gone.
 */
const projectParams = workspaceParams.extend({ projectId: z.string() });

/** A project as the API shows it. */
const project = z.object({
  id: uuid,
  workspaceId: uuid,
  key: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  archived: z.boolean(),
  /** Whether work from outside waits in the triage inbox before reaching the board. */
  triageEnabled: z.boolean().default(false),
  /** Who watches its triage, a week each in this order. */
  triageRota: z.array(uuid).default([]),
  /** The day the rota was set; its first week is the one this falls in. */
  triageRotaFrom: z.string().nullable().default(null),
  /** How many cards each column should hold at most, by status; a column not named has none. */
  wipLimits: wipLimitsSchema.default({}),
  /** Whether a parent moves to done by itself once every sub-issue is done or cancelled. */
  closeParentWhenDone: z.boolean().default(false),
  /** Automatic cycles: each this many weeks long, or null when the board plans its own. */
  cycleWeeks: z.number().int().nullable().default(null),
  /** Days of rest between one automatic cycle and the next. */
  cycleCooldownDays: z.number().int().default(0),
  /** The first automatic cycle's first day. */
  cycleStartsOn: z.string().nullable().default(null),
  /** How many automatic cycles are kept planned beyond the current one. */
  cyclesAhead: z.number().int().default(CYCLES_AHEAD_DEFAULT),
  /** Whether an ended cycle's unfinished issues move on to the next by themselves. */
  cycleAutoRollover: z.boolean().default(true),
  /** Whose calendar the automatic cycles' days are on. */
  cycleTimeZone: z.string().default('UTC'),
  /** After how many days untouched an issue waiting in To do is cancelled; null for never. */
  autoCloseAfterDays: z.number().int().nullable().default(null),
  /** Whether auto-close takes issues already untouched that long, not only from when it was turned on. */
  autoCloseOlderToo: z.boolean().default(false),
  /** How the board estimates its issues: in time, points or sizes. */
  estimateScale: z.enum(ESTIMATE_SCALES).default('time'),
  /** The board's own response times, hours per priority; null when it follows the workspace's. */
  resolveTargets: resolveTargetsSchema.nullable().default(null),
  /** Whether work moved to Done waits in In review for an approver first. */
  requireApproval: z.boolean().default(false),
  /** Who approves its work, by user id; none for any admin. */
  approverIds: z.array(uuid).default([]),
  /** The issue types it uses (issue-types.ts); none for every type. */
  typeIds: z.array(uuid).default([]),
  /** Read only by the people added to it (private boards). */
  private: z.boolean().default(false),
  createdBy: uuid,
  createdAt: timestamp,
  updatedAt: timestamp,
});

export const projectContracts = {
  'projects.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects',
    summary:
      "A workspace's projects you may read, oldest first, each with its count of open issues: a private board you are not on is left out, an admin's list included.",
    params: workspaceParams,
    response: z.object({
      projects: z.array(
        project
          .pick({
            id: true,
            key: true,
            name: true,
            description: true,
            archived: true,
            triageEnabled: true,
            triageRota: true,
            wipLimits: true,
            closeParentWhenDone: true,
            cycleWeeks: true,
            cycleCooldownDays: true,
            cycleStartsOn: true,
            cyclesAhead: true,
            cycleAutoRollover: true,
            cycleTimeZone: true,
            autoCloseAfterDays: true,
            autoCloseOlderToo: true,
            estimateScale: true,
            resolveTargets: true,
            requireApproval: true,
            approverIds: true,
            typeIds: true,
            private: true,
            createdAt: true,
          })
          .extend({
            openIssues: z.number().int(),
            /** Undecided issues in its triage inbox, not counting snoozed ones. */
            triagePending: z.number().int().default(0),
          }),
      ),
    }),
  }),
  'projects.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects',
    summary: 'Make a project; its key is derived from the name unless given.',
    params: workspaceParams,
    body: createProjectSchema,
    status: 201,
    response: z.object({ project }),
  }),
  'projects.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects/:projectId',
    summary: 'One project.',
    params: projectParams,
    response: z.object({ project }),
  }),
  'projects.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/projects/:projectId',
    summary:
      'Rename a project, change its description, archive it, turn its triage inbox on or off, set how many cards each column should hold, have a parent close once every sub-issue is done, turn automatic cycles on, off or to another schedule (turning them on plans the current cycle and those ahead at once), have issues left untouched in To do for 30, 60, 90 or 180 days cancelled by themselves (counted from when it is turned on), choose whether the board estimates in time, points or sizes (every issue keeps its minutes and points either way), or give the board its own response times per priority (null follows the workspace’s).',
    params: projectParams,
    body: updateProjectSchema,
    response: z.object({ project }),
  }),
  'projects.delete': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/projects/:projectId',
    summary: 'Delete a project and its issues.',
    params: projectParams,
    status: 204,
    response: null,
  }),
} as const;
