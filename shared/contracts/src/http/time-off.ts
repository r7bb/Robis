import { z } from 'zod';
import { dueDateSchema } from '../schemas.ts';
import { TIME_OFF_MAX } from '../work-days.ts';
import { contract } from './contract.ts';

const timeOff = z.object({ days: z.array(z.string()) });

/**
 * Your own days away (holiday, leave): shown to the members of workspaces
 * you share, on the calendar and beside your name. Yours alone to set.
 */
export const timeOffContracts = {
  'timeOff.get': contract({
    method: 'GET',
    path: '/me/time-off',
    summary: 'The days you are away, in order.',
    response: timeOff,
  }),
  'timeOff.set': contract({
    method: 'PUT',
    path: '/me/time-off',
    summary:
      'Set the days you are away, such as a holiday; kept each once and in order, and shown to the members of workspaces you share.',
    body: z.object({ days: z.array(dueDateSchema).max(TIME_OFF_MAX) }),
    response: timeOff,
  }),
} as const;
