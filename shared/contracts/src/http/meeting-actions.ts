import { z } from 'zod';
import { ARISING_STATES } from '../actions-arising.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract } from './contract.ts';

/**
 * Actions from the last meeting: the follow-ups written in the notes of the
 * meeting before, each with how its issue stands now, to go through at the
 * start of this one. Whoever may read the meeting reads them. An issue on
 * a private board the reader is not on says only that it is hidden.
 */

const meetingParams = workspaceParams.extend({ meetingId: z.string() });

/** The issue a follow-up became, as the reader may see it. */
const arisingIssue = z.discriminatedUnion('state', [
  z.object({
    state: z.enum(ARISING_STATES),
    id: uuid,
    key: z.string(),
    title: z.string(),
    /** Whose it is; null for nobody, or once their account has gone. */
    assignee: z.object({ name: z.string() }).nullable(),
    /** Done after the meeting before ended. */
    finishedSince: z.boolean(),
  }),
  /** On a private board the reader is not on: no key, no title, no state. */
  z.object({ state: z.literal('hidden') }),
  /** No issue has this key any more: deleted, in the Trash, or its board's key changed. */
  z.object({ state: z.literal('missing'), key: z.string() }),
]);

const arisingAction = z.object({
  /** Its line in the notes, counted from 0. */
  line: z.number().int(),
  /** The line's words, without the keys at its end. */
  text: z.string(),
  /** Ticked in the notes, or made into an issue. */
  doneInNotes: z.boolean(),
  /** The issue it became; null for a follow-up never made into one. */
  issue: arisingIssue.nullable(),
});

export const meetingActionsContracts = {
  'meetingActions.arising': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/meetings/:meetingId/actions-arising',
    summary:
      'Actions from the last meeting: the follow-ups in the notes of the latest earlier meeting in the workspace whose notes hold any, one of the same title first, each with its issue as it stands now (open, done or canceled, its assignee, and whether it was done after that meeting ended). An issue on a private board you are not on reads only as hidden; a key no issue has any more reads as missing. Counts leave out cancelled, hidden and missing ones. Null `previous` when no earlier meeting has follow-ups.',
    params: meetingParams,
    response: z.object({
      previous: z.object({ id: uuid, title: z.string(), startsAt: z.string() }).nullable(),
      actions: z.array(arisingAction),
      counts: z.object({ open: z.number().int(), done: z.number().int() }),
    }),
  }),
} as const;
