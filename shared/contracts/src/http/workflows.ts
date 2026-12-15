import { z } from 'zod';
import { isTimeZone } from '../calendar.ts';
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

/**
 * The triage workflow's job (slice 3): queued in the transaction that
 * files an issue on a board with triage on, while the workflow is active.
 */
export const WORKFLOW_TRIAGE_JOB = 'workflow.triage';
export type WorkflowTriageJob = { workspaceId: string; issueId: string };

/** The stale review chaser's look (slice 4): hourly, each workspace once a day. */
export const STALE_REVIEWS_JOB = 'workflow.stale_reviews';

/**
 * How the stale review chaser goes: the working days unchanged before each
 * step, how often one issue may be chased, and how many chases one person
 * may be sent in a day.
 */
export const REVIEW_CHASE = {
  days: { nudge: 3, comment: 5, approver: 7 },
  issueGapDays: 3,
  perPersonPerDay: 5,
  /** The UTC hour from which a day's look runs. */
  fromHourUtc: 9,
} as const;

/**
 * When the weekly update is drafted (slice 5): Fridays (5, counting Sunday
 * as 0) from 15:00 on the workflow's own zone's clock, each board once a
 * week. The look runs hourly in the API, which keeps the drafts.
 */
export const WEEKLY_UPDATE = { weekday: 5, hour: 15 } as const;
export const WEEKLY_UPDATE_JOB = 'workflow.weekly_update';

/**
 * Rewording one weekly draft (slice 6), queued by the API after it drafts a
 * board where an admin turned rewording on. The worker asks the operator's
 * language model, within the same daily bound as triage summaries, and
 * keeps the answer beside the template text; without a provider, over the
 * bound or on any failure, the template text alone stays.
 */
export const WEEKLY_REWORD_JOB = 'workflow.weekly_reword';
export type WeeklyRewordJob = { workspaceId: string; draftId: string };

/**
 * Each workflow as people read it: its name, what it does in one sentence
 * (all a member sees on the Automations page), the agent member it runs
 * as, and whether an admin may let it set priority and labels directly.
 */
export const WORKFLOW_CATALOGUE: Record<
  WorkflowKey,
  { name: string; sentence: string; agentName: string; directWrites: boolean }
> = {
  triage: {
    name: 'Triage new issues',
    sentence:
      'When an issue is filed on a board with triage on, it comments the likely duplicates, priority, label and who is on duty, and proposes them for that person to approve.',
    agentName: 'Triage workflow',
    directWrites: true,
  },
  stale_reviews: {
    name: 'Chase stale reviews',
    sentence:
      'Each day it looks for issues waiting in review for three working days: it nudges the assignee on day 3, comments on day 5 and tells the board’s approver on day 7.',
    agentName: 'Review chaser',
    directWrites: false,
  },
  weekly_update: {
    name: 'Draft the weekly update',
    sentence:
      'On Fridays at 15:00 it drafts each board’s project update from its week, for the person named to approve; nothing is posted until they press Post.',
    agentName: 'Weekly update workflow',
    directWrites: false,
  },
};

/**
 * What one run and one workspace's day may hold. A run that reaches a
 * bound stops and says so in its runs; so does a workspace's day.
 */
export const WORKFLOW_LIMITS = {
  /** Calls one run may make. */
  stepsPerRun: 30,
  /** Comments, nudges and proposals one run may make. */
  writesPerRun: 12,
  /** How long one run may take; its token lives five minutes regardless. */
  runMs: 120_000,
  /** Runs of all its workflows a workspace may have in a day (UTC). */
  runsPerDay: 500,
  /** Proposals all its workflows may make in a day (UTC). */
  proposalsPerDay: 200,
} as const;

/**
 * A workflow whose proposals were mostly declined pauses itself: over the
 * last thirty days, at least this many answered and more than half
 * declined.
 */
export const AUTO_PAUSE = { days: 30, minAnswered: 5 } as const;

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

const counts = z.object({
  approved: z.number().int(),
  declined: z.number().int(),
  expired: z.number().int(),
  pending: z.number().int(),
});

const workflow = z.object({
  key: z.enum(WORKFLOW_KEYS),
  name: z.string(),
  sentence: z.string(),
  enabled: z.boolean(),
  /** When it was paused, and why: by an admin, or by itself. */
  pausedAt: timestamp.nullable(),
  pauseNote: z.string().nullable(),
  /** The agent member it runs as, once it has been turned on. */
  agent: z.object({ id: uuid, name: z.string() }).nullable(),
  /** Whether an admin let it set priority and labels without asking. */
  directPriority: z.boolean(),
  directLabels: z.boolean(),
  /** Whether this workflow could be let set anything directly at all. */
  directWrites: z.boolean(),
  /** Its proposals over the last thirty days, by how they ended. */
  proposals: counts,
  /** Its runs this month (UTC). */
  runsThisMonth: z.number().int(),
  /** The zone whose clock it keeps, for the weekly update; null is UTC. */
  zone: z.string().nullable(),
  /** Whether it may be reworded by a language model: only the weekly update can be. */
  rewordable: z.boolean(),
  /** Whether an admin turned rewording on. */
  reword: z.boolean(),
  /** Its calls to the language model this month (UTC). */
  providerCallsThisMonth: z.number().int(),
});
export type WorkflowView = z.infer<typeof workflow>;

const workflowParams = workspaceParams.extend({ key: z.string() });

const person = z.object({ id: uuid, name: z.string() });
/** A board and who an admin named to approve its workflow work. */
const boardApprover = z.object({
  projectId: uuid,
  key: z.string(),
  name: z.string(),
  approver: person.nullable(),
});
export type BoardApprover = z.infer<typeof boardApprover>;

const issueParams = workspaceParams.extend({ issueId: z.string() });
const proposalParams = workspaceParams.extend({ proposalId: z.string() });

export const workflowContracts = {
  'workflows.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/workflows',
    summary:
      'The catalogue of agent workflows: each in a sentence, whether it is on or paused, its agent, and a month of its proposals and runs.',
    params: workspaceParams,
    response: z.object({
      /** The switch that pauses every workflow here at once. */
      allPaused: z.boolean(),
      /** Whether this server's operator set up a language model at all. */
      providerReady: z.boolean(),
      workflows: z.array(workflow),
    }),
  }),
  'workflows.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/workflows/:key',
    summary:
      'For admins: turn a workflow on (which adds its agent member) or off, pause or resume it, let it set priority or labels directly, and let a language model reword the weekly update.',
    params: workflowParams,
    body: z
      .object({
        enabled: z.boolean(),
        paused: z.boolean(),
        directPriority: z.boolean(),
        directLabels: z.boolean(),
        zone: z.string().max(64).refine(isTimeZone, { message: 'Not a time zone' }),
        reword: z.boolean(),
      })
      .partial()
      .refine((v) => Object.keys(v).length > 0, { message: 'No change' }),
    response: z.object({ workflow }),
  }),
  'workflows.pauseAll': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/workflows/paused',
    summary: 'For admins: pause every workflow here at once, or let them run again.',
    params: workspaceParams,
    body: z.object({ paused: z.boolean() }),
    response: z.object({ allPaused: z.boolean() }),
  }),
  'workflows.approvers': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/workflows/approvers',
    summary:
      'Each board and who approves its workflow work: the weekly update draft is for them, and the stale review chaser tells them on day 7.',
    params: workspaceParams,
    response: z.object({ boards: z.array(boardApprover) }),
  }),
  'workflows.setApprover': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/workflows/approvers/:projectId',
    summary:
      'For admins: name the person who approves a board’s workflow work, a member who is not a guest, or nobody.',
    params: workspaceParams.extend({ projectId: z.string() }),
    body: z.object({ userId: uuid.nullable() }),
    response: z.object({ board: boardApprover }),
  }),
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
  'proposals.mine': contract({
    method: 'GET',
    path: '/proposals/mine',
    summary:
      'Changes waiting for you to approve or decline, across every workspace you may see into: those you were asked, those anyone who may edit issues may answer, and all of them for an admin. Oldest first, at most fifty a workspace.',
    response: z.object({
      proposals: z.array(proposal.extend({ workspaceId: uuid, workspaceName: z.string() })),
    }),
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
