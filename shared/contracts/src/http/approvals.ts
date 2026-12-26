import { z } from 'zod';
import { SEND_BACK_REASON_MAX } from '../approval.ts';
import { ISSUE_STATUSES } from '../domain.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Approval before done: on a board that asks for it, work moved to Done
 * waits in In review until an approver approves it (to Done) or sends it
 * back with a reason (to In progress). Whoever did the work may not
 * approve it unless they are the only approver. Ids in paths stay plain
 * strings: one that is not here is a 404.
 */

const approval = z.object({
  /** The issue's status now. */
  status: z.enum(ISSUE_STATUSES),
  /** Whether it waits for approval now. */
  awaiting: z.boolean(),
  /** When it was moved to Done and began to wait; null when not waiting. */
  askedAt: timestamp.nullable(),
  /** Who moved it to Done, by name; null when not waiting, or by a rule. */
  askedByName: z.string().nullable(),
  /** Who may approve the board's work, by name: those it names, or with none, its admins. */
  approvers: z.array(z.object({ id: uuid, name: z.string() })),
  /** Whether the asker may approve it: an approver who did not do the work, or the only one. */
  canApprove: z.boolean(),
  /** Whether the asker may send it back: any of its approvers. */
  canSendBack: z.boolean(),
});

const issueParams = workspaceParams.extend({ issueId: z.string() });

export const approvalContracts = {
  'approvals.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/issues/:issueId/approval',
    summary:
      'Whether an issue waits for approval, who moved it to Done, who may approve its board’s work, and whether the asker may approve it or send it back.',
    params: issueParams,
    response: approval,
  }),
  'approvals.approve': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/issues/:issueId/approval/approve',
    summary:
      'Approve work waiting for approval: it moves to Done, recorded. Refused with 403 for someone who is not an approver, or who did the work while others may approve it.',
    params: issueParams,
    response: approval,
  }),
  'approvals.sendBack': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/issues/:issueId/approval/send-back',
    summary:
      'Send work waiting for approval back to In progress, with the reason posted as a comment. Any of its approvers may.',
    params: issueParams,
    body: z.object({ reason: z.string().trim().min(1).max(SEND_BACK_REASON_MAX) }),
    response: approval,
  }),
} as const;
