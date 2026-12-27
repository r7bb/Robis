import { z } from 'zod';
import { FIRST_WEEK_MARKS, FIRST_WEEK_STEPS } from '../first-week.ts';
import { workspaceParams } from './common.ts';
import { contract } from './contract.ts';

const firstWeekState = z.object({
  /** Whether the list is shown: only to someone who joined, in their first days, until put away. */
  shown: z.boolean(),
  /** The steps their role can do, in order, each done or not; empty when not shown. */
  steps: z.array(z.object({ id: z.enum(FIRST_WEEK_STEPS), done: z.boolean() })),
});

/** Your first week in a workspace you joined: a short list that ticks itself. Yours alone. */
export const firstWeekContracts = {
  'firstWeek.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/first-week',
    summary:
      'Your first week here, if you joined this workspace rather than made it: each step and whether you have done it, read from what you have already done here. Nobody else reads it.',
    params: workspaceParams,
    response: firstWeekState,
  }),
  'firstWeek.mark': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/first-week/marks',
    summary:
      'Tell your first week what nothing else records: you opened a board, this device is set up (or you skipped that step), or you put the list away.',
    params: workspaceParams,
    body: z.object({ mark: z.enum(FIRST_WEEK_MARKS) }),
    response: firstWeekState,
  }),
} as const;
