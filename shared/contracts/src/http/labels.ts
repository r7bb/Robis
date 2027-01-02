import { z } from 'zod';
import { ISSUE_STATUSES, LABEL_COLOURS } from '../domain.ts';
import { withoutHiddenMarks } from '../hidden-marks.ts';
import { ISSUE_LABELS_MAX, uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Labels (C1): a workspace's own, each a name and a colour from the fixed
 * palette. Ids in paths stay plain strings: one that is not a label here,
 * however malformed, is the same 404 as one that is gone.
 */

const label = z.object({
  id: uuid,
  name: z.string(),
  colour: z.enum(LABEL_COLOURS),
  /** What it is for, shown wherever it is; null until someone writes one. */
  description: z.string().nullable().default(null),
  createdAt: timestamp,
});

/** The most issues listed under a label at once; the total says if there are more. */
export const LABEL_ISSUES_SHOWN = 50;

/** The most a label's description holds. */
export const LABEL_DESCRIPTION_MAX = 200;

/**
 * A description as written, without hidden marks: trimmed, and blank means
 * none. The limits come first, so the API's description of it keeps them.
 */
const labelDescription = z
  .string()
  .trim()
  .max(LABEL_DESCRIPTION_MAX, `Keep it to ${LABEL_DESCRIPTION_MAX} characters`)
  .transform((text) => withoutHiddenMarks(text).trim() || null)
  .nullable();
/** A name, without hidden marks; one that is nothing but those is blank. */
const labelName = z
  .string()
  .trim()
  .min(1, 'Name the label')
  .max(40)
  .transform((text) => withoutHiddenMarks(text).trim())
  .pipe(z.string().min(1, 'Name the label'));

export const labelContracts = {
  'labels.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/labels',
    summary:
      "A workspace's labels, by name, each with how many issues carry it and, asked with=rules, how many automation rules name it.",
    params: workspaceParams,
    query: z.object({ with: z.enum(['rules']).optional() }),
    response: z.object({
      labels: z.array(
        // How many issues carry it, and how many automation rules name it, so
        // deleting or renaming it is weighed knowingly.
        label.extend({
          issues: z.number().int().nonnegative().default(0),
          rules: z.number().int().nonnegative().default(0),
        }),
      ),
    }),
  }),
  'labels.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/labels',
    summary: 'Make a label; names are unique in a workspace, whatever their case.',
    params: workspaceParams,
    body: z.object({
      name: labelName,
      colour: z.enum(LABEL_COLOURS),
      description: labelDescription.optional(),
    }),
    status: 201,
    response: z.object({ label }),
  }),
  'labels.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/labels/:labelId',
    summary:
      'Change a label: its name (still unique in the workspace, whatever the case; rules naming it follow), colour or description.',
    params: workspaceParams.extend({ labelId: z.string() }),
    body: z
      .object({
        name: labelName.optional(),
        colour: z.enum(LABEL_COLOURS).optional(),
        description: labelDescription.optional(),
      })
      .refine((body) => Object.values(body).some((value) => value !== undefined), {
        message: 'Say what to change',
      }),
    response: z.object({ label }),
  }),
  'labels.delete': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/labels/:labelId',
    summary: 'Delete a label; it comes off every issue that had it.',
    params: workspaceParams.extend({ labelId: z.string() }),
    status: 204,
    response: null,
  }),
  'labels.merge': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/labels/:labelId/merge',
    summary:
      'Merge a label into another: every issue with it gets the other instead, rules naming it name the other, and it is deleted.',
    params: workspaceParams.extend({ labelId: z.string() }),
    body: z.object({ into: uuid }),
    response: z.object({
      /** The label kept. */
      label,
      /** How many issues gained the kept label; those that had both just lose the other. */
      moved: z.number().int().nonnegative(),
    }),
  }),
  'labels.issues': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/labels/:labelId/issues',
    summary:
      'The issues a label is on, across every project: open work first, then most recently changed.',
    params: workspaceParams.extend({ labelId: z.string() }),
    response: z.object({
      issues: z.array(
        z.object({
          id: uuid,
          key: z.string(),
          title: z.string(),
          status: z.enum(ISSUE_STATUSES),
          projectId: uuid,
          projectName: z.string(),
        }),
      ),
      /** All of them; the list stops at LABEL_ISSUES_SHOWN. */
      total: z.number().int().nonnegative(),
    }),
  }),
  'issues.setLabels': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/issues/:issueId/labels',
    summary: "Set an issue's labels: exactly these, replacing what it had.",
    params: workspaceParams.extend({ issueId: z.string() }),
    body: z.object({ labelIds: z.array(uuid).max(ISSUE_LABELS_MAX) }),
    response: z.object({ labelIds: z.array(uuid) }),
  }),
};
