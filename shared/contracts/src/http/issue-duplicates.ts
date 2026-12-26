import { z } from 'zod';
import { ISSUE_STATUSES } from '../domain.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract } from './contract.ts';

/**
 * Marking an issue a duplicate of another, from the issue's own page, as
 * triage does for one still waiting. The duplicate is closed as Cancelled;
 * the customers who asked for it and the people watching it go to the
 * original, which may be on any board of the workspace. Undoing it clears
 * the mark and puts the duplicate back where it stood, if it is still
 * cancelled; what moved to the original stays there.
 */

const issueParams = workspaceParams.extend({ issueId: z.string() });

const status = z.enum(ISSUE_STATUSES);

/** The original, as the duplicate's page names it. */
const original = z.object({ id: uuid, key: z.string(), title: z.string(), status });

export const issueDuplicateContracts = {
  'issues.markDuplicate': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/issues/:issueId/duplicate-of',
    summary:
      'Mark an issue a duplicate of another in the workspace and close it as Cancelled; its customer requests and watchers go to the original. Never itself, never one waiting in triage, and never one that is already, through any chain, a duplicate of this issue.',
    params: issueParams,
    body: z.object({ duplicateOfId: uuid }),
    response: z.object({
      issue: z.object({ id: uuid, status, duplicateOf: original }),
      /** Customer requests moved to the original; one the original has already, or past its limit, stays. */
      requestsMoved: z.number().int().nonnegative(),
      /** People who now watch the original as well. */
      watchersAdded: z.number().int().nonnegative(),
    }),
  }),
  'issues.unmarkDuplicate': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/issues/:issueId/duplicate-of',
    summary:
      'Say an issue is not a duplicate after all: the mark is cleared, and a duplicate still cancelled goes back to the status it had before it was marked. Customer requests and watchers stay on the original.',
    params: issueParams,
    response: z.object({ issue: z.object({ id: uuid, status }) }),
  }),
} as const;
