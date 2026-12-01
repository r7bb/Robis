import { z } from 'zod';
import { dueDateSchema, uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract } from './contract.ts';

const listed = z.object({
  count: z.number().int().nonnegative(),
  issues: z.array(
    z.object({ id: uuid, key: z.string(), title: z.string(), dueOn: z.string().nullable() }),
  ),
});

/** One board's last seven days: what shipped, what slipped past its day, what is blocked. */
const boardWeek = z.object({
  projectId: uuid,
  projectName: z.string(),
  projectKey: z.string(),
  shipped: listed,
  /** Still open, with a due day in the last seven days that has gone by. */
  slipped: listed,
  /** Open, waiting on an issue not yet done or canceled. */
  blocked: listed,
  /** Issues filed on the board in the seven days. */
  filed: z.number().int().nonnegative(),
});

export const boardWeekContracts = {
  'boards.week': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/week',
    summary:
      'Each board’s last seven days, for Sapha’s weekly summary: what shipped, what slipped past its due day, what is blocked, and how much was filed. Boards with nothing to say are left out.',
    params: workspaceParams,
    query: z.object({ today: dueDateSchema.optional() }),
    response: z.object({ boards: z.array(boardWeek) }),
  }),
} as const;
