import { z } from 'zod';
import { ROLES } from '../rbac.ts';
import { resolveTargetsSchema } from '../resolve-target.ts';
import {
  confirmPasswordSchema,
  createWorkspaceSchema,
  dueDateSchema,
  updateWorkspaceSchema,
  uuid,
} from '../schemas.ts';
import { WORKSPACE_DAYS_OFF_MAX } from '../work-days.ts';
import { contract, timestamp } from './contract.ts';

const workspaceParams = z.object({ workspaceId: uuid });

/**
 * A workspace as the API shows it. The theme is a plain string, as stored:
 * an id the web app no longer knows falls back rather than failing.
 */
const workspace = z.object({
  id: uuid,
  name: z.string(),
  slug: z.string(),
  theme: z.string(),
  /** Everyone here must sign in with two-factor (C4); defaults off. */
  requireTwoFactor: z.boolean().default(false),
  /** People here may post stories (B2); defaults on, owners decide. */
  storiesEnabled: z.boolean().default(true),
  /**
   * The Social extras pack (X6): stories, a picture a day and its memes, and
   * Different shots. `false` hides them all; null, as older workspaces have,
   * is "as before" (`socialExtrasOn`). New workspaces start with false.
   */
  socialExtras: z.boolean().nullable().default(null),
  /** People here may write to each other directly; off until an owner turns it on. */
  directMessagesEnabled: z.boolean().default(false),
  /** Members may publish proof of work pages naming this workspace; on unless an admin turns it off. */
  proofPagesEnabled: z.boolean().default(true),
  /** Days a direct message is kept; null keeps it until its author deletes it. */
  directRetentionDays: z.number().int().nullable().default(null),
  /** Made with example work in it, to look around and throw away (C5). */
  demo: z.boolean().default(false),
  /** Days nobody here works besides weekends, such as public holidays, in order. */
  daysOff: z.array(z.string()).default([]),
  /** Hours an open issue of each priority may take to resolve; none set, none shown. */
  resolveTargets: resolveTargetsSchema.default({}),
  /** Team check ins: a round every this many weeks; null while off, as they start. */
  checkinEveryWeeks: z.number().int().nullable().default(null),
  /** This is a member organization (O8): seats, handovers, motions, minutes and yearly dates. */
  organizationMode: z.boolean().default(false),
  /** Holders of voting seats may appoint proxies at meetings; off until an owner or admin allows it. */
  allowProxies: z.boolean().default(false),
  /** Days of notice a meeting asks for (organization mode), 1 to 60; null for none. */
  meetingNoticeDays: z.number().int().nullable().default(null),
  createdBy: uuid,
  createdAt: timestamp,
  updatedAt: timestamp,
});

/** A workspace, with the caller's role in it. */
const workspaceWithRole = workspace.extend({ role: z.enum(ROLES) });

/** One entry of a workspace's activity feed. */
export const activityEvent = z.object({
  id: uuid,
  actorId: uuid.nullable(),
  actorName: z.string().nullable(),
  /** As the trail recorded it: a person, an agent (B5), or Robis itself. */
  actorKind: z.enum(['human', 'agent', 'system', 'rule']),
  entityType: z.string(),
  entityId: uuid,
  eventType: z.string(),
  /** What the event recorded, with a member's personal fields until erased. */
  payload: z.record(z.string(), z.unknown()),
  createdAt: timestamp,
});

export const workspaceContracts = {
  'workspaces.list': contract({
    method: 'GET',
    path: '/workspaces',
    summary: 'The workspaces you are a member of, oldest first.',
    response: z.object({
      workspaces: z.array(
        workspace
          .pick({ id: true, name: true, slug: true, theme: true, demo: true, createdAt: true })
          .extend({ role: z.enum(ROLES) }),
      ),
    }),
  }),
  'workspaces.create': contract({
    method: 'POST',
    path: '/workspaces',
    summary:
      'Make a workspace, with you as its owner and a #general channel. With `organization`, it is a member organization: organization mode on and, with a template, its seats (each with a binder), yearly dates and quorum, in the same transaction and audited as the switch in Settings is (never an agent). Left out, it is a team, as before.',
    body: createWorkspaceSchema,
    status: 201,
    response: z.object({ workspace: workspaceWithRole }),
  }),
  'workspaces.createDemo': contract({
    method: 'POST',
    path: '/workspaces/demo',
    summary:
      'Make a demo workspace with example issues, a document, a channel and a meeting, or return the one you already own.',
    body: z.object({
      /** Where the demo meeting is set, so it lands in working hours; UTC if not a known zone. */
      timeZone: z.string().max(64).optional(),
    }),
    status: 201,
    response: z.object({ workspace: workspaceWithRole, projectId: uuid }),
  }),
  'workspaces.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId',
    summary: 'One workspace you are a member of.',
    params: workspaceParams,
    response: z.object({ workspace: workspaceWithRole }),
  }),
  'workspaces.setSocialExtras': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/social-extras',
    summary:
      'Turn the Social extras pack (stories, a picture a day and its memes, Different shots) on or off; owners only. Off hides them and refuses their routes; nothing is deleted.',
    params: workspaceParams,
    body: z.object({ enabled: z.boolean() }),
    response: z.object({ socialExtras: z.boolean() }),
  }),
  'workspaces.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId',
    summary: 'Rename a workspace or change its theme.',
    params: workspaceParams,
    body: updateWorkspaceSchema,
    response: z.object({ workspace }),
  }),
  'workspaces.setDaysOff': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/days-off',
    summary:
      'Set the days nobody in the workspace works besides weekends, such as public holidays; admins only. Plans and moved due days step over them.',
    params: workspaceParams,
    body: z.object({ days: z.array(dueDateSchema).max(WORKSPACE_DAYS_OFF_MAX) }),
    response: z.object({ daysOff: z.array(z.string()) }),
  }),
  'workspaces.setResolveTargets': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/resolve-targets',
    summary:
      'Set how long an open issue of each priority may take to resolve, in hours; a priority left out has no target. Admins only.',
    params: workspaceParams,
    body: z.object({ targets: resolveTargetsSchema }),
    response: z.object({ resolveTargets: resolveTargetsSchema }),
  }),
  'workspaces.setTwoFactorRequired': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/two-factor-required',
    summary:
      'Require two-factor sign-in of everyone in the workspace, or stop; turning it on needs it on your own account.',
    params: workspaceParams,
    body: z.object({ required: z.boolean() }),
    response: z.object({ workspace }),
  }),
  'workspaces.delete': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId',
    summary: 'Delete a workspace and everything in it, confirmed with your password.',
    params: workspaceParams,
    body: confirmPasswordSchema,
    status: 204,
    response: null,
  }),
  'workspaces.activity': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/activity',
    summary: 'The last 100 things that happened in a workspace, newest first.',
    params: workspaceParams,
    response: z.object({ events: z.array(activityEvent) }),
  }),
} as const;
