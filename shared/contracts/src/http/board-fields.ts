import { z } from 'zod';
import {
  BOARD_FIELD_DESCRIPTION_MAX,
  BOARD_FIELD_KINDS,
  BOARD_FIELD_NAME_MAX,
  BOARD_FIELDS_MAX,
  BOARD_FIELDS_ON_CARD_MAX,
  fieldOptionsInput,
} from '../board-fields.ts';
import { LABEL_COLOURS } from '../domain.ts';
import { withoutHiddenMarks } from '../hidden-marks.ts';
import { ISSUE_TYPES_KEPT_MAX } from '../issue-types.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * A board's own fields (board-fields.ts): anyone who may read the board
 * reads them; whoever may set the board's rules adds, changes, orders and
 * deletes them. An issue's values are set and cleared through the issue's
 * own update (`fields` on `issues.update`), so they travel with it, offline
 * too. Ids in paths stay plain strings: one that is not here is a 404.
 */

const fieldName = z
  .string()
  .trim()
  .min(1, 'Name the field')
  .max(BOARD_FIELD_NAME_MAX, `Keep it to ${BOARD_FIELD_NAME_MAX} characters`)
  .transform((text) => withoutHiddenMarks(text).trim())
  .pipe(z.string().min(1, 'Name the field'));

const description = z
  .string()
  .trim()
  .max(BOARD_FIELD_DESCRIPTION_MAX, `Keep it to ${BOARD_FIELD_DESCRIPTION_MAX} characters`)
  .transform((text) => {
    const clean = withoutHiddenMarks(text).trim();
    return clean === '' ? null : clean;
  })
  .nullable();

const bound = z.number().finite().nullable();

const option = z.object({ id: uuid, name: z.string(), colour: z.enum(LABEL_COLOURS) });

const boardField = z.object({
  id: uuid,
  projectId: uuid,
  name: z.string(),
  /** Set when it is made, never changed. */
  kind: z.enum(BOARD_FIELD_KINDS),
  description: z.string().nullable(),
  /** A select field's choices, in their order; none for other kinds. */
  options: z.array(option),
  /** A number field's lowest and highest, or null for no bound. */
  min: z.number().nullable(),
  max: z.number().nullable(),
  /** An issue cannot be moved to Done without a value for it. */
  required: z.boolean(),
  /** Shown on the board's cards; at most two fields a board are. */
  onCard: z.boolean(),
  /** Its place among the board's, lowest first. */
  position: z.number().int(),
  /** The issue types it applies to (issue-types.ts); none for every issue. */
  typeIds: z.array(uuid).default([]),
  /** How many of the board's issues have a value for it. */
  issues: z.number().int().nonnegative().default(0),
  createdAt: timestamp,
});

const settings = {
  description,
  options: fieldOptionsInput,
  min: bound,
  max: bound,
  required: z.boolean(),
  onCard: z.boolean(),
  /** Only for issues of these types, each one of the workspace's; none for every issue. */
  typeIds: z
    .array(uuid)
    .max(ISSUE_TYPES_KEPT_MAX)
    .refine((ids) => new Set(ids).size === ids.length, 'Name each type once'),
};

const boundsInOrder = (v: { min?: number | null; max?: number | null }) =>
  v.min === undefined || v.max === undefined || v.min === null || v.max === null || v.min <= v.max;

const projectParams = workspaceParams.extend({ projectId: z.string() });
const fieldParams = workspaceParams.extend({ fieldId: z.string() });

export const boardFieldContracts = {
  'boardFields.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects/:projectId/fields',
    summary:
      'A board’s own fields in their order, each with how many of its issues have a value for it.',
    params: projectParams,
    response: z.object({ fields: z.array(boardField) }),
  }),
  'boardFields.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/fields',
    summary: `Add a field to a board, last in its order: text, number, select, multi select, date, person, checkbox or link. Names are unique on a board whatever their case; at most ${BOARD_FIELDS_MAX} a board, ${BOARD_FIELDS_ON_CARD_MAX} of them on its cards. A required field must have a value before an issue moves to Done (400 field_required).`,
    params: projectParams,
    body: z
      .object({ name: fieldName, kind: z.enum(BOARD_FIELD_KINDS) })
      .extend(z.object(settings).partial().shape)
      .refine(boundsInOrder, 'The lowest must not be above the highest'),
    status: 201,
    response: z.object({ field: boardField }),
  }),
  'boardFields.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/fields/:fieldId',
    summary:
      'Change a board’s field: its name, description, choices (send each to keep with its id; one left out is taken off every issue), bounds, whether it is required or on the cards. Its kind stays.',
    params: fieldParams,
    body: z
      .object({ name: fieldName, ...settings })
      .partial()
      .refine((v) => Object.keys(v).length > 0, 'No fields to update')
      .refine(boundsInOrder, 'The lowest must not be above the highest'),
    response: z.object({ field: boardField }),
  }),
  'boardFields.reorder': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/projects/:projectId/fields/order',
    summary: 'Put a board’s fields in a new order: every one of them, each once, first to last.',
    params: projectParams,
    body: z.object({
      fieldIds: z
        .array(uuid)
        .max(BOARD_FIELDS_MAX)
        .refine((ids) => new Set(ids).size === ids.length, 'Name each field once'),
    }),
    response: z.object({ fields: z.array(boardField) }),
  }),
  'boardFields.remove': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/fields/:fieldId',
    summary: 'Delete a board’s field, and every issue’s value for it.',
    params: fieldParams,
    status: 204,
    response: null,
  }),
} as const;
