import { z } from 'zod';
import { dueDateSchema, uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Project updates: a few words on how a board is going, with the team's
 * own judgement of it, on the board and on the feed beside the health
 * worked out from its issues. Members write them; an author or an admin
 * takes one down.
 */

export const PROJECT_UPDATE_HEALTH = ['on_track', 'at_risk', 'off_track'] as const;
export type ProjectUpdateHealth = (typeof PROJECT_UPDATE_HEALTH)[number];
export const PROJECT_UPDATE_MAX_LENGTH = 2000;
/** An update older than this is not shown on the feed: it no longer says how things are. */
export const PROJECT_UPDATE_FRESH_DAYS = 30;

const update = z.object({
  id: uuid,
  projectId: uuid,
  health: z.enum(PROJECT_UPDATE_HEALTH),
  body: z.string(),
  authorId: uuid,
  authorName: z.string(),
  /** Who approved it, when it was posted from a weekly draft; null when written by hand. */
  approvedByName: z.string().nullable(),
  /** The workflow agent that drafted it, when one did; posted by its approver all the same. */
  draftedByName: z.string().nullable().default(null),
  createdAt: timestamp,
});

/**
 * Weekly status drafts: a board's week written out from its issues, with a
 * suggested health and why. Only posted once someone who may write updates
 * has read, edited and approved it; discarded otherwise.
 */
export const UPDATE_DRAFT_STATUSES = ['pending', 'approved', 'discarded'] as const;
export type UpdateDraftCounts = {
  shipped: number;
  slipped: number;
  blocked: number;
  started: number;
};

const draft = z.object({
  id: uuid,
  projectId: uuid,
  /** The last of the seven days it covers. */
  weekEndsOn: z.string(),
  health: z.enum(PROJECT_UPDATE_HEALTH),
  reason: z.string(),
  body: z.string(),
  counts: z.object({
    shipped: z.number().int().nonnegative(),
    slipped: z.number().int().nonnegative(),
    blocked: z.number().int().nonnegative(),
    started: z.number().int().nonnegative(),
  }),
  /** Who asked for it; null when the weekly look prepared it. */
  preparedByName: z.string().nullable(),
  preparedAt: timestamp,
  /** The weekly update workflow's agent, when it drafted this one. */
  agentName: z.string().nullable().default(null),
  /** Who it is for: they alone post it while they may. Null: anyone who may write updates. */
  approverName: z.string().nullable().default(null),
  /** Whether you may post it. */
  canPost: z.boolean().default(true),
  /** The same week reworded by a language model, when rewording is on; unchecked by anyone. */
  generatedBody: z.string().nullable().default(null),
});

const projectParams = workspaceParams.extend({ projectId: z.string() });

export const projectUpdateContracts = {
  'projectUpdates.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects/:projectId/updates',
    summary: 'A board’s written updates, newest first, the latest twenty.',
    params: projectParams,
    response: z.object({ updates: z.array(update) }),
  }),
  'projectUpdates.latest': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/project-updates/latest',
    summary: 'Each board’s latest written update from the last thirty days, for the feed.',
    params: workspaceParams,
    response: z.object({ updates: z.array(update) }),
  }),
  'projectUpdates.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/updates',
    summary: 'Write how a board is going, and whether it is on track, at risk or off track.',
    params: projectParams,
    body: z.object({
      health: z.enum(PROJECT_UPDATE_HEALTH),
      body: z.string().trim().min(1).max(PROJECT_UPDATE_MAX_LENGTH),
    }),
    status: 201,
    response: z.object({ update }),
  }),
  'projectUpdates.remove': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/project-updates/:updateId',
    summary: 'Take down an update you wrote, or as an admin, any.',
    params: workspaceParams.extend({ updateId: z.string() }),
    status: 204,
    response: null,
  }),
  'updateDrafts.current': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects/:projectId/update-draft',
    summary: 'The weekly status draft waiting on a board, if any, for those who may write updates.',
    params: projectParams,
    response: z.object({ draft: draft.nullable() }),
  }),
  'updateDrafts.prepare': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/update-draft',
    summary:
      'Write a status draft from the board’s last seven days, to today: what shipped, slipped, is blocked and was started, with a suggested health. Replaces the one waiting, if any. Nothing is posted.',
    params: projectParams,
    body: z.object({ today: dueDateSchema.optional() }),
    status: 201,
    response: z.object({ draft }),
  }),
  'updateDrafts.approve': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/update-drafts/:draftId/approve',
    summary:
      'Post a waiting draft, as edited, as a project update approved by you. The draft is kept as approved.',
    params: workspaceParams.extend({ draftId: z.string() }),
    body: z.object({
      health: z.enum(PROJECT_UPDATE_HEALTH),
      body: z.string().trim().min(1).max(PROJECT_UPDATE_MAX_LENGTH),
    }),
    status: 201,
    response: z.object({ update }),
  }),
  'updateDrafts.discard': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/update-drafts/:draftId',
    summary: 'Discard a waiting draft without posting it.',
    params: workspaceParams.extend({ draftId: z.string() }),
    status: 204,
    response: null,
  }),
} as const;
