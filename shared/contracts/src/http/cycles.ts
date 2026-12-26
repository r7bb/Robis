import { z } from 'zod';
import { ISSUE_STATUSES } from '../domain.ts';
import { dueDateSchema, uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract } from './contract.ts';

/**
 * Cycles: stretches of days a board plans work for, such as two weeks, each
 * with how its issues stand. Members plan and change them; whoever made one,
 * or may manage the board, removes it, leaving its issues unplanned.
 */

/** A cycle is at most this many days, both ends counted. */
export const CYCLE_DAYS_MAX = 56;

const cycle = z.object({
  id: uuid,
  projectId: uuid,
  name: z.string(),
  startsOn: z.string(),
  endsOn: z.string(),
  total: z.number().int().nonnegative(),
  done: z.number().int().nonnegative(),
  canceled: z.number().int().nonnegative(),
  inProgress: z.number().int().nonnegative(),
  /** How many of its open issues were carried on from an earlier cycle. */
  carried: z.number().int().nonnegative().default(0),
  /** How many of its issues were put in after its first day: work added mid-cycle. */
  added: z.number().int().nonnegative(),
  /** The estimates on its issues, the cancelled left out, in minutes. */
  estimatedMinutes: z.number().int().nonnegative().default(0),
  /** The estimates on those of them done. */
  estimatedDoneMinutes: z.number().int().nonnegative().default(0),
  /** How many of its open issues have no estimate, so the hours leave them out. */
  unestimatedOpen: z.number().int().nonnegative().default(0),
  /** The points on its issues, the cancelled left out, for a board estimating in points or sizes. */
  estimatedPoints: z.number().int().nonnegative().default(0),
  /** The points on those of them done. */
  estimatedDonePoints: z.number().int().nonnegative().default(0),
  /** How many of its open issues have no points. */
  unpointedOpen: z.number().int().nonnegative().default(0),
});

const fields = {
  name: z.string().trim().min(1).max(80),
  startsOn: dueDateSchema,
  endsOn: dueDateSchema,
};

/** A running cycle, with its board and the first few issues still open. */
const runningCycle = cycle.extend({
  projectName: z.string(),
  projectKey: z.string(),
  open: z.array(
    z.object({
      id: uuid,
      key: z.string(),
      title: z.string(),
      status: z.enum(ISSUE_STATUSES),
      /** How many cycles it was carried on from, unfinished. */
      carriedOver: z.number().int().nonnegative().default(0),
    }),
  ),
});

export const cycleContracts = {
  'cycles.current': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/cycles/current',
    summary:
      'The cycles running today on the workspace’s boards, each with how its issues stand and the first few still open, work under way first.',
    params: workspaceParams,
    query: z.object({ today: dueDateSchema.optional() }),
    response: z.object({ cycles: z.array(runningCycle) }),
  }),
  'cycles.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects/:projectId/cycles',
    summary: 'A board’s cycles, earliest first, each with how many of its issues are done.',
    params: workspaceParams.extend({ projectId: z.string() }),
    response: z.object({ cycles: z.array(cycle) }),
  }),
  'cycles.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/cycles',
    summary: 'Plan a cycle on a board: a name and the days it runs, at most eight weeks.',
    params: workspaceParams.extend({ projectId: z.string() }),
    body: z.object({
      ...fields,
      /** The planner's zone, whose calendar the days are; UTC when not known. */
      timeZone: z.string().max(64).optional(),
    }),
    status: 201,
    response: z.object({ cycle }),
  }),
  'cycles.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/cycles/:cycleId',
    summary: 'Rename a cycle or move its days.',
    params: workspaceParams.extend({ cycleId: z.string() }),
    body: z
      .object(fields)
      .partial()
      .refine((v) => Object.keys(v).length > 0, 'No fields to update'),
    response: z.object({ cycle }),
  }),
  'cycles.rollover': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/cycles/:cycleId/rollover',
    summary:
      'Move a cycle’s unfinished issues, those not done or canceled, to another cycle on the same board.',
    params: workspaceParams.extend({ cycleId: z.string() }),
    body: z.object({ toCycleId: uuid }),
    response: z.object({ moved: z.number().int().nonnegative(), cycle }),
  }),
  'cycles.burnup': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/cycles/:cycleId/burnup',
    summary:
      'How many of a cycle’s issues were done, and how many were planned, by the end of each of its days so far, on the asker’s calendar, out of how many are planned now (canceled ones left out).',
    params: workspaceParams.extend({ cycleId: z.string() }),
    query: z.object({ timeZone: z.string().max(64).optional() }),
    response: z.object({
      startsOn: z.string(),
      endsOn: z.string(),
      today: z.string(),
      planned: z.number().int().nonnegative(),
      done: z.array(z.number().int().nonnegative()),
      /** What was planned by the end of each of those days: grows as work is added mid-cycle. */
      scope: z.array(z.number().int().nonnegative()),
    }),
  }),
  'cycles.remove': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/cycles/:cycleId',
    summary: 'Remove a cycle; its issues stay on the board, unplanned.',
    params: workspaceParams.extend({ cycleId: z.string() }),
    status: 204,
    response: null,
  }),
} as const;
