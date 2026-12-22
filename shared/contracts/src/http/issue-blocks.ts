import { z } from 'zod';
import { ISSUE_STATUSES } from '../domain.ts';
import { dueDateSchema, uuid } from '../schemas.ts';
import { SHIFT_WORK_DAYS_MAX } from '../work-days.ts';
import { workspaceParams } from './common.ts';
import { contract } from './contract.ts';

/**
 * Blocked by: one issue holding up another. An issue lists what it waits on
 * and what waits on it; a board learns which of its issues still wait.
 */

/** The most issues one issue may wait on. */
export const BLOCKERS_MAX = 20;

const issueParams = workspaceParams.extend({ issueId: z.string() });

const related = z.object({
  id: uuid,
  key: z.string(),
  title: z.string(),
  status: z.enum(ISSUE_STATUSES),
  /** Its due day, if set, so a blocker due after the issue it holds up can be pointed out. */
  dueOn: z.string().nullable(),
});

/** The most issues moved at once when what they wait on moves. */
export const WAITING_SHIFT_MAX = 100;

/** An open issue waiting on another, with the day it is due. */
const dated = z.object({ id: uuid, key: z.string(), title: z.string(), dueOn: z.string() });

const blocks = z.object({
  /** What this issue waits on. */
  blockedBy: z.array(related),
  /** What waits on this issue. */
  blocking: z.array(related),
  /**
   * Where a chain of waiting ends: open issues reached through an open
   * blocker that waits itself, and that wait on nothing open. What really
   * holds this issue up. Empty when every open blocker waits on nothing.
   */
  atRoot: z.array(related),
});

export const issueBlockContracts = {
  'issues.blocks': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/issues/:issueId/blocks',
    summary: 'What an issue waits on, and what waits on it.',
    params: issueParams,
    response: blocks,
  }),
  'issues.waitingDue': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/issues/:issueId/waiting-due',
    summary:
      'The open issues with a due day that wait on this one, however far round: what would move if its due day moved.',
    params: issueParams,
    response: z.object({ issues: z.array(dated) }),
  }),
  'issues.shiftWaitingDue': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/issues/:issueId/waiting-due',
    summary:
      'Move the due days of open issues waiting on this one later by working days. Each is named with the due day it was seen with, and only moved if it still waits on this one and is still due then, so sending it twice moves nothing twice.',
    params: issueParams,
    body: z.object({
      workDays: z.number().int().min(1).max(SHIFT_WORK_DAYS_MAX),
      issues: z
        .array(z.object({ id: uuid, dueOn: dueDateSchema }))
        .min(1)
        .max(WAITING_SHIFT_MAX),
    }),
    response: z.object({ moved: z.array(dated) }),
  }),
  'issues.addBlocker': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/issues/:issueId/blocked-by',
    summary:
      'Say an issue waits on another in this workspace; refused if it is itself, or would make a loop.',
    params: issueParams,
    body: z.object({ blockerId: uuid }),
    status: 201,
    response: blocks,
  }),
  'issues.removeBlocker': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/issues/:issueId/blocked-by/:blockerId',
    summary: 'Say an issue no longer waits on another.',
    params: issueParams.extend({ blockerId: z.string() }),
    response: blocks,
  }),
  'projects.blocked': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects/:projectId/blocked',
    summary:
      'The issues on a board that still wait on an issue not yet done or canceled, and the open links touching the board.',
    params: workspaceParams.extend({ projectId: z.string() }),
    response: z.object({
      issueIds: z.array(uuid),
      /**
       * Each link where both issues are still open and either is on this
       * board, keyed for reading: what a card waits on, and what it holds up.
       */
      links: z.array(
        z.object({
          blockedId: uuid,
          blockedKey: z.string(),
          blockerId: uuid,
          blockerKey: z.string(),
        }),
      ),
    }),
  }),
} as const;
