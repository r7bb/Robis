import { z } from 'zod';
import { withoutHiddenMarks } from '../hidden-marks.ts';
import { dueDateSchema, uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';
import { PROJECT_UPDATE_HEALTH } from './project-updates.ts';

/**
 * Initiatives: a named goal that groups several of a workspace's boards and
 * shows their progress and health together. A board may sit under several.
 * Anyone who may read the boards reads them; anyone who may change a board
 * makes, changes and removes them. Ids in paths stay plain strings: one
 * that is not here is a 404.
 */

/** The most initiatives one workspace keeps. */
export const INITIATIVES_MAX = 100;

/** The most boards one initiative groups. */
export const INITIATIVE_PROJECTS_MAX = 50;

/** The longest an initiative's name may be. */
export const INITIATIVE_NAME_MAX = 80;

/** The longest an initiative's description may be. */
export const INITIATIVE_DESCRIPTION_MAX = 2000;

/** Where an initiative stands: not started, under way, reached, or let go. */
export const INITIATIVE_STATUSES = ['planned', 'active', 'done', 'dropped'] as const;
export type InitiativeStatus = (typeof INITIATIVE_STATUSES)[number];

/** A name, trimmed and without hidden marks; one that is nothing but those is blank. */
const initiativeName = z
  .string()
  .trim()
  .min(1, 'Name the initiative')
  .max(INITIATIVE_NAME_MAX, `Keep it to ${INITIATIVE_NAME_MAX} characters`)
  .transform((text) => withoutHiddenMarks(text).trim())
  .pipe(z.string().min(1, 'Name the initiative'));

/** Plain text as written, without hidden marks: trimmed, and blank means none. */
const initiativeDescription = z
  .string()
  .trim()
  .max(INITIATIVE_DESCRIPTION_MAX, `Keep it to ${INITIATIVE_DESCRIPTION_MAX} characters`)
  .transform((text) => withoutHiddenMarks(text).trim() || null)
  .nullable();

/** How many of an initiative's boards last said they were each health, or said nothing lately. */
const healthCounts = z.object({
  on_track: z.number().int().nonnegative(),
  at_risk: z.number().int().nonnegative(),
  off_track: z.number().int().nonnegative(),
  none: z.number().int().nonnegative(),
});

const initiative = z.object({
  id: uuid,
  name: z.string(),
  description: z.string().nullable(),
  ownerId: uuid.nullable(),
  ownerName: z.string().nullable(),
  targetOn: z.string().nullable(),
  status: z.enum(INITIATIVE_STATUSES),
  createdAt: timestamp,
  updatedAt: timestamp,
  /** Its boards, archived ones included. */
  projectCount: z.number().int().nonnegative(),
  /** Issues on its boards, out of triage; a board under it twice is counted once. */
  issuesTotal: z.number().int().nonnegative(),
  /** Of those, the done and the cancelled. */
  issuesClosed: z.number().int().nonnegative(),
  health: healthCounts,
});

/** One of an initiative's boards, with how far along it is and how it said it was going. */
const initiativeProject = z.object({
  id: uuid,
  key: z.string(),
  name: z.string(),
  archived: z.boolean(),
  issuesTotal: z.number().int().nonnegative(),
  issuesClosed: z.number().int().nonnegative(),
  /** Its latest written update's health from the last thirty days; null when there is none. */
  health: z.enum(PROJECT_UPDATE_HEALTH).nullable(),
  healthAt: timestamp.nullable(),
  /** The boards it waits on that are not finished yet: not archived, with work still open. */
  waitsOn: z.array(z.object({ id: uuid, name: z.string() })).default([]),
});

const initiativeDetail = z.object({ initiative, projects: z.array(initiativeProject) });

const initiativeParams = workspaceParams.extend({ initiativeId: z.string() });

export const initiativeContracts = {
  'initiatives.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/initiatives',
    summary:
      'A workspace’s initiatives, by name, each with how many boards it groups, how many of their issues are closed out of all, and how many boards last said they were on track, at risk or off track.',
    params: workspaceParams,
    response: z.object({ initiatives: z.array(initiative) }),
  }),
  'initiatives.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/initiatives/:initiativeId',
    summary: 'One initiative with its boards, each with its progress and latest health.',
    params: initiativeParams,
    response: initiativeDetail,
  }),
  'initiatives.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/initiatives',
    summary:
      'Start an initiative: a name and, if wanted, what it is for, who owns it, the day it is aimed at and where it stands (active unless told).',
    params: workspaceParams,
    body: z.object({
      name: initiativeName,
      description: initiativeDescription.optional(),
      ownerId: uuid.nullable().optional(),
      targetOn: dueDateSchema.nullable().optional(),
      status: z.enum(INITIATIVE_STATUSES).optional(),
    }),
    status: 201,
    response: z.object({ initiative }),
  }),
  'initiatives.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/initiatives/:initiativeId',
    summary: 'Change an initiative’s name, description, owner, day or status.',
    params: initiativeParams,
    body: z
      .object({
        name: initiativeName,
        description: initiativeDescription,
        ownerId: uuid.nullable(),
        targetOn: dueDateSchema.nullable(),
        status: z.enum(INITIATIVE_STATUSES),
      })
      .partial()
      .refine((v) => Object.keys(v).length > 0, 'No fields to update'),
    response: z.object({ initiative }),
  }),
  'initiatives.delete': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/initiatives/:initiativeId',
    summary: 'Delete an initiative; its boards stay as they are.',
    params: initiativeParams,
    status: 204,
    response: null,
  }),
  'initiatives.addProject': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/initiatives/:initiativeId/projects',
    summary:
      'Put one of this workspace’s boards under an initiative. Adding one already there changes nothing.',
    params: initiativeParams,
    body: z.object({ projectId: uuid }),
    status: 201,
    response: initiativeDetail,
  }),
  'initiatives.removeProject': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/initiatives/:initiativeId/projects/:projectId',
    summary: 'Take a board out of an initiative; the board stays as it is.',
    params: initiativeParams.extend({ projectId: z.string() }),
    response: initiativeDetail,
  }),
} as const;
