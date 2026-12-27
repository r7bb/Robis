import { z } from 'zod';
import { ISSUE_PRIORITIES, ISSUE_STATUSES, USER_KINDS } from '../domain.ts';
import {
  HANDOFF_INSTRUCTIONS_MAX,
  HANDOFF_NOTE_MAX,
  HANDOFF_STATUSES,
  HANDOFF_SUMMARY_MAX,
  isHttpsUrl,
} from '../handoffs.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';
import { PULL_REQUEST_STATES } from './github.ts';

/**
 * Handing an issue to a coding agent. A person hands it over and may call
 * it off; the agent, with its own token through the MCP server, lists what
 * waits for it, picks one up for a full brief, reports progress as
 * comments and finishes it. An agent sees only what was handed to itself.
 * Ids in paths stay plain strings: one that is not here is a 404.
 */

const issueParams = workspaceParams.extend({ issueId: z.string() });
const handoffParams = workspaceParams.extend({ handoffId: z.string() });

/** How an issue in a brief bears on the one handed over. */
export const HANDOFF_LINK_KINDS = [
  'parent',
  'sub_issue',
  'blocked_by',
  'blocking',
  'related',
] as const;

/** A hand-off as people in the workspace see it on the issue. */
const handoff = z.object({
  id: uuid,
  issueId: uuid,
  agentId: uuid,
  agentName: z.string(),
  /** Who handed it over; null once their account is gone. */
  askedByName: z.string().nullable(),
  instructions: z.string().nullable(),
  status: z.enum(HANDOFF_STATUSES),
  branch: z.string(),
  summary: z.string().nullable(),
  pullRequestUrl: z.string().nullable(),
  createdAt: timestamp,
  pickedUpAt: timestamp.nullable(),
  finishedAt: timestamp.nullable(),
});

/** One waiting for the agent, as it lists them. */
const waiting = z.object({
  id: uuid,
  issueId: uuid,
  issueKey: z.string(),
  title: z.string(),
  status: z.enum(HANDOFF_STATUSES),
  instructions: z.string().nullable(),
  branch: z.string(),
  askedByName: z.string().nullable(),
  createdAt: timestamp,
});

const linkedIssue = z.object({
  kind: z.enum(HANDOFF_LINK_KINDS),
  key: z.string(),
  title: z.string(),
  status: z.enum(ISSUE_STATUSES),
});

/** Everything an agent needs to start on the work, from one call. */
const handoffBrief = z.object({
  handoff: z.object({
    id: uuid,
    status: z.enum(HANDOFF_STATUSES),
    branch: z.string(),
    instructions: z.string().nullable(),
    askedByName: z.string().nullable(),
    createdAt: timestamp,
  }),
  issue: z.object({
    id: uuid,
    key: z.string(),
    title: z.string(),
    description: z.string().nullable(),
    status: z.enum(ISSUE_STATUSES),
    priority: z.enum(ISSUE_PRIORITIES),
    dueOn: z.string().nullable(),
    /** Where it is in the web app, from the site's root. */
    path: z.string(),
  }),
  acceptanceCriteria: z.array(z.string()),
  comments: z.array(
    z.object({
      authorName: z.string(),
      authorKind: z.enum(USER_KINDS),
      body: z.string(),
      createdAt: timestamp,
    }),
  ),
  linkedIssues: z.array(linkedIssue),
  pullRequests: z.array(
    z.object({
      repo: z.string(),
      number: z.number().int(),
      title: z.string(),
      url: z.string(),
      state: z.enum(PULL_REQUEST_STATES),
    }),
  ),
  /** Repositories this workspace's pull requests came from, when GitHub is connected. */
  repositories: z.array(z.object({ name: z.string(), url: z.string() })),
  /** The same brief as plain Markdown, ready to read or to paste into a prompt. */
  text: z.string(),
});

export type HandoffBrief = z.input<typeof handoffBrief>;

const instructions = z.string().trim().max(HANDOFF_INSTRUCTIONS_MAX);

export const handoffContracts = {
  'handoffs.forIssue': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/issues/:issueId/handoffs',
    summary:
      'The hand-offs of this issue to coding agents, newest first, and the agents it may be handed to.',
    params: issueParams,
    response: z.object({
      handoffs: z.array(handoff),
      agents: z.array(z.object({ id: uuid, name: z.string(), username: z.string() })),
    }),
  }),
  'handoffs.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/issues/:issueId/handoffs',
    summary:
      'Hand this issue to one of the workspace’s agents, with instructions if you like. The agent becomes its delegate. People only; one open hand-off per issue.',
    params: issueParams,
    body: z.object({
      agentId: uuid,
      instructions: instructions.optional(),
    }),
    status: 201,
    response: z.object({ handoff }),
  }),
  'handoffs.cancel': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/handoffs/:handoffId/cancel',
    summary: 'Call off a hand-off that is still waiting or being worked on. People only.',
    params: handoffParams,
    response: z.object({ handoff }),
  }),
  'handoffs.mine': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/agent/handoffs',
    summary:
      'For an agent: the hand-offs to it here that are waiting or picked up, oldest first. Agents only.',
    params: workspaceParams,
    response: z.object({ handoffs: z.array(waiting) }),
  }),
  'handoffs.pickUp': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/agent/handoffs/:handoffId/pick-up',
    summary:
      'For an agent: take a hand-off to it, and get the full brief. Asking again for one already picked up gives the brief again. Agents only.',
    params: handoffParams,
    response: z.object({ brief: handoffBrief }),
  }),
  'handoffs.report': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/agent/handoffs/:handoffId/report',
    summary:
      'For an agent: a progress note on a hand-off it picked up, posted on the issue as its comment. Agents only.',
    params: handoffParams,
    body: z.object({ note: z.string().trim().min(1).max(HANDOFF_NOTE_MAX) }),
    status: 201,
    response: z.object({ commentId: uuid }),
  }),
  'handoffs.finish': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/agent/handoffs/:handoffId/finish',
    summary:
      'For an agent: finish a hand-off with a summary, posted on the issue, and the pull request if there is one. A GitHub pull request shows on the issue as a linked one does. Agents only.',
    params: handoffParams,
    body: z.object({
      summary: z.string().trim().min(1).max(HANDOFF_SUMMARY_MAX),
      pullRequestUrl: z
        .string()
        .trim()
        .max(500)
        .refine(isHttpsUrl, 'A pull request address starts with https://')
        .optional(),
    }),
    response: z.object({ handoff }),
  }),
};
