import { z } from 'zod';
import { ISSUE_PRIORITIES } from '../domain.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Agent workflows (docs/proposals/dms-and-agent-workflows.md, Part 2): a
 * named sequence of steps an agent member runs from a trigger or a
 * schedule. Its comments and nudges are advice and go straight out; a
 * write is a proposal, waiting for a person's yes, unless an admin let the
 * workflow set priority or labels directly.
 */

/** The fixed catalogue: there is no builder. */
export const WORKFLOW_KEYS = ['triage', 'stale_reviews', 'weekly_update'] as const;
export type WorkflowKey = (typeof WORKFLOW_KEYS)[number];

export const PROPOSAL_STATUSES = ['pending', 'approved', 'declined', 'expired'] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

/** A proposal nobody answered lapses after this many days. */
export const PROPOSAL_EXPIRY_DAYS = 7;
/** Why it was declined, at most this long. */
export const PROPOSAL_REASON_MAX = 300;
/** Labels one proposal may add. */
export const PROPOSAL_LABELS_MAX = 3;
/** The fields a proposal may change, as the trail and the page name them. */
export const PROPOSAL_FIELDS = ['priority', 'labelIds', 'assigneeId'] as const;
export type ProposalField = (typeof PROPOSAL_FIELDS)[number];

/**
 * What a proposal may change on an issue: a priority, labels to add, an
 * assignee. Each field is the issue update's own (the same priority enum,
 * the same id); approving runs the result through the update schema
 * itself, so a proposal can never carry what a person's edit could not.
 */
export const proposalChangeSchema = z
  .object({
    priority: z.enum(ISSUE_PRIORITIES).optional(),
    labelIds: z.array(uuid).min(1).max(PROPOSAL_LABELS_MAX).optional(),
    assigneeId: uuid.optional(),
  })
  .strict()
  .refine((change) => Object.values(change).some((value) => value !== undefined), {
    message: 'A proposal changes something',
  });
export type ProposalChange = z.infer<typeof proposalChangeSchema>;

/** A step's name, as a workflow's runs and the trail show it. */
const stepName = z.string().regex(/^[a-z_]{1,40}$/, 'A step is named in lower case');

const proposal = z.object({
  id: uuid,
  /** The workflow that proposed it; null for the workspace's triage agent. */
  workflow: z.enum(WORKFLOW_KEYS).nullable(),
  step: z.string(),
  issueId: uuid,
  issueKey: z.string(),
  issueTitle: z.string(),
  agentId: uuid,
  agentName: z.string(),
  /** Who is asked; null when anyone who may edit the issue may answer. */
  approverId: uuid.nullable(),
  approverName: z.string().nullable(),
  change: z.object({
    priority: z.enum(ISSUE_PRIORITIES).optional(),
    labelIds: z.array(uuid).optional(),
    assigneeId: uuid.optional(),
  }),
  /** The change in words: "Priority High, label Bug, assign Sam". */
  summary: z.string(),
  status: z.enum(PROPOSAL_STATUSES),
  reason: z.string().nullable(),
  createdAt: timestamp,
  expiresAt: timestamp,
  decidedAt: timestamp.nullable(),
  decidedByName: z.string().nullable(),
  /** Whether the reader may approve or decline it now. */
  canDecide: z.boolean(),
});
export type Proposal = z.infer<typeof proposal>;

const issueParams = workspaceParams.extend({ issueId: z.string() });
const proposalParams = workspaceParams.extend({ proposalId: z.string() });

export const workflowContracts = {
  'proposals.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/issues/:issueId/proposals',
    summary:
      'For a workflow agent or the triage agent: propose a change to an issue. What an admin let the workflow set directly (priority, labels) is applied at once; the rest waits for a person.',
    params: issueParams,
    body: z.object({ step: stepName, change: proposalChangeSchema }),
    status: 201,
    response: z.object({
      proposal: proposal.nullable(),
      /** The fields set at once, as the workflow was allowed to. */
      applied: z.array(z.enum(PROPOSAL_FIELDS)),
    }),
  }),
  'proposals.forIssue': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/issues/:issueId/proposals',
    summary: 'Changes proposed for an issue and still waiting for a person.',
    params: issueParams,
    response: z.object({ proposals: z.array(proposal) }),
  }),
  'proposals.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/proposals/:proposalId',
    summary: 'One proposal, as it stands.',
    params: proposalParams,
    response: z.object({ proposal }),
  }),
  'proposals.approve': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/proposals/:proposalId/approve',
    summary:
      'Approve a proposal: its change is made as you, through the same writes as your own edit, with the agent named as delegate.',
    params: proposalParams,
    response: z.object({ proposal }),
  }),
  'proposals.decline': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/proposals/:proposalId/decline',
    summary: 'Decline a proposal, with a reason if you like; nothing changes.',
    params: proposalParams,
    body: z.object({ reason: z.string().trim().max(PROPOSAL_REASON_MAX).optional() }),
    response: z.object({ proposal }),
  }),
} as const;
