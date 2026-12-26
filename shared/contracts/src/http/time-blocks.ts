import { z } from 'zod';
import { ISSUE_STATUSES } from '../domain.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Plan my week: blocks of time you plan to spend on issues, on quarter
 * hours, twelve hours at most each, never overlapping one another. Yours
 * alone: nobody else in the workspace, admins included, can read them.
 */

const instant = z.iso.datetime({ offset: true });

const block = z.object({
  id: uuid,
  issueId: uuid,
  issueKey: z.string(),
  issueTitle: z.string(),
  issueStatus: z.enum(ISSUE_STATUSES),
  startsAt: timestamp,
  endsAt: timestamp,
});

const span = z.object({ startsAt: instant, endsAt: instant });
const blockParams = workspaceParams.extend({ blockId: z.string() });

export const timeBlockContracts = {
  'timeBlocks.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/time-blocks',
    summary:
      'Your own time blocks here that touch a span of days (nine at most), earliest first, with each issue’s key, title and status.',
    params: workspaceParams,
    query: z.object({ from: instant, to: instant }),
    response: z.object({ blocks: z.array(block) }),
  }),
  'timeBlocks.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/time-blocks',
    summary:
      'Plan time on an issue: a block on quarter hours, twelve hours at most, not over another of yours.',
    params: workspaceParams,
    body: span.extend({ issueId: z.string() }).strict(),
    status: 201,
    response: z.object({ block }),
  }),
  'timeBlocks.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/time-blocks/:blockId',
    summary: 'Move one of your time blocks, or change how long it is.',
    params: blockParams,
    body: span.strict(),
    response: z.object({ block }),
  }),
  'timeBlocks.remove': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/time-blocks/:blockId',
    summary: 'Remove one of your time blocks.',
    params: blockParams,
    status: 204,
    response: null,
  }),
} as const;
