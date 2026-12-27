import { z } from 'zod';
import { LABEL_COLOURS } from '../domain.ts';
import { withoutHiddenMarks } from '../hidden-marks.ts';
import {
  ISSUE_TYPE_DESCRIPTION_MAX,
  ISSUE_TYPE_ICONS,
  ISSUE_TYPE_NAME_MAX,
  ISSUE_TYPES_KEPT_MAX,
  ISSUE_TYPES_MAX,
} from '../issue-types.ts';
import { LOCALES } from '../locales.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Issue types (issue-types.ts): kept for the workspace. Anyone who may read
 * its issues reads them; whoever may set boards' rules adds, renames,
 * orders, archives and puts them back, and says which a board uses. An
 * issue's type is set through the issue's own create and update (`typeId`),
 * so it travels with it, offline too. Ids in paths stay plain strings: one
 * that is not here is a 404.
 */

const typeName = z
  .string()
  .trim()
  .min(1, 'Name the type')
  .max(ISSUE_TYPE_NAME_MAX, `Keep it to ${ISSUE_TYPE_NAME_MAX} characters`)
  .transform((text) => withoutHiddenMarks(text).trim())
  .pipe(z.string().min(1, 'Name the type'));

const description = z
  .string()
  .trim()
  .max(ISSUE_TYPE_DESCRIPTION_MAX, `Keep it to ${ISSUE_TYPE_DESCRIPTION_MAX} characters`)
  .transform((text) => {
    const clean = withoutHiddenMarks(text).trim();
    return clean === '' ? null : clean;
  })
  .nullable();

const issueType = z.object({
  id: uuid,
  name: z.string(),
  icon: z.enum(ISSUE_TYPE_ICONS),
  colour: z.enum(LABEL_COLOURS),
  description: z.string().nullable(),
  /** Its place among the workspace's, lowest first. */
  position: z.number().int(),
  /** Kept on the issues that have it, but no longer offered. */
  archived: z.boolean(),
  /** The issue template an issue of this type starts from when it is filed, or null. */
  templateId: uuid.nullable(),
  /** How many issues have it. */
  issues: z.number().int().nonnegative().default(0),
  createdAt: timestamp,
});

const types = z.object({ types: z.array(issueType) });

/** The language the starting types are named in; English when not said. */
const startingIn = z.object({ locale: z.enum(LOCALES).optional() });

const typeParams = workspaceParams.extend({ typeId: z.string() });
const projectParams = workspaceParams.extend({ projectId: z.string() });

export const issueTypeContracts = {
  'issueTypes.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/issue-types',
    summary:
      'The workspace’s issue types in their order, archived ones too, each with how many issues have it. None until someone first opens the types or makes one.',
    params: workspaceParams,
    response: types,
  }),
  'issueTypes.start': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/issue-types/start',
    summary:
      'Give a workspace with no types yet the starting three, Task, Bug and Feature, in the language asked for; a workspace that has types keeps them as they are. No issue is given a type.',
    params: workspaceParams,
    body: startingIn,
    response: types,
  }),
  'issueTypes.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/issue-types',
    summary: `Add a type, last in the order; a workspace with none gets the starting three first. Names are unique whatever their case; at most ${ISSUE_TYPES_MAX} in use and ${ISSUE_TYPES_KEPT_MAX} kept.`,
    params: workspaceParams,
    body: startingIn.extend({
      name: typeName,
      icon: z.enum(ISSUE_TYPE_ICONS),
      colour: z.enum(LABEL_COLOURS),
      description: description.optional(),
      templateId: uuid.nullable().optional(),
    }),
    status: 201,
    response: z.object({ type: issueType }),
  }),
  'issueTypes.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/issue-types/:typeId',
    summary:
      'Rename a type, change its icon, colour, description or starting template, or archive it or put it back. An archived type stays on its issues but cannot be picked.',
    params: typeParams,
    body: z
      .object({
        name: typeName,
        icon: z.enum(ISSUE_TYPE_ICONS),
        colour: z.enum(LABEL_COLOURS),
        description,
        templateId: uuid.nullable(),
        archived: z.boolean(),
      })
      .partial()
      .refine((v) => Object.keys(v).length > 0, 'No fields to update'),
    response: z.object({ type: issueType }),
  }),
  'issueTypes.reorder': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/issue-types/order',
    summary:
      'Put the workspace’s types in a new order: every one of them, each once, first to last.',
    params: workspaceParams,
    body: z.object({
      typeIds: z
        .array(uuid)
        .max(ISSUE_TYPES_KEPT_MAX)
        .refine((ids) => new Set(ids).size === ids.length, 'Name each type once'),
    }),
    response: types,
  }),
  'issueTypes.forBoard': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/projects/:projectId/issue-types',
    summary:
      'Say which types a board uses: those named, or every type for none. Issues already there keep the type they have.',
    params: projectParams,
    body: z.object({
      typeIds: z
        .array(uuid)
        .max(ISSUE_TYPES_KEPT_MAX)
        .refine((ids) => new Set(ids).size === ids.length, 'Name each type once'),
    }),
    response: z.object({ typeIds: z.array(uuid) }),
  }),
} as const;
