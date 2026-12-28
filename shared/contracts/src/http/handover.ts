import { z } from 'zod';
import { DECISION_STATES } from '../decisions.ts';
import { ISSUE_STATUSES } from '../domain.ts';
import { withoutHiddenMarks } from '../hidden-marks.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Joining or leaving a team mid-term. Before someone leaves (or an admin
 * removes them): what they hold here, each piece handed to a teammate or
 * left unassigned in one step through the same write paths as anywhere
 * else, and a short handover note posted on the team's feed in their name.
 * None of it is required: leaving works without it. A newcomer's catch-up:
 * what the team agreed, decided, said it would try, has waiting for
 * someone, has coming up, and the handover notes of the last 60 days.
 */

/** The longest a handover note may be. */
export const HANDOVER_NOTE_MAX = 2000;

/** Pieces of one kind that one handover may hand on; what anyone holds, with room. */
export const HANDOVER_ITEMS_MAX = 100;

/** How far back a catch-up reads handover notes. */
export const HANDOVER_NOTES_DAYS = 60;

/** Decisions, retrospective cards, open issues and meetings a catch-up shows. */
export const CATCH_UP_DECISIONS = 5;
export const CATCH_UP_UNASSIGNED = 10;
export const CATCH_UP_MEETINGS = 5;
export const CATCH_UP_NOTES = 20;

/** Why one piece was left as it was. */
export const HANDOVER_SKIP_REASONS = [
  /** Not here, or on a board the person handing over may not read. */
  'not_found',
  /** Not theirs to hand on: someone else holds it now. */
  'not_theirs',
  /** The person handing over may not change it. */
  'forbidden',
  /** Already as asked. */
  'unchanged',
] as const;

export const HANDOVER_KINDS = ['issue', 'decision', 'meeting'] as const;

const subjectParams = workspaceParams.extend({ userId: z.string() });

/** One piece and who takes it: a teammate, or null to leave it with nobody. */
const handOn = z.object({ id: z.string().max(64), to: uuid.nullable() });

const items = z.array(handOn).max(HANDOVER_ITEMS_MAX).default([]);

const holdings = z.object({
  /** Open issues assigned to them, on boards the asker may read, oldest first. */
  issues: z.array(
    z.object({
      id: uuid,
      key: z.string(),
      title: z.string(),
      status: z.enum(ISSUE_STATUSES),
      boardName: z.string(),
    }),
  ),
  /** Decisions they own with a day to look at them again, soonest first. */
  decisions: z.array(
    z.object({
      id: uuid,
      key: z.string(),
      title: z.string(),
      status: z.enum(DECISION_STATES),
      revisitOn: z.string(),
    }),
  ),
  /** Meetings they organise that are still to come, soonest first. */
  meetings: z.array(z.object({ id: uuid, title: z.string(), nextStartsAt: timestamp })),
  /** Whether the asker may post a handover note (it goes on the feed). */
  mayWriteNote: z.boolean(),
});

const catchUp = z.object({
  /** Whether Home offers it: someone who joined in the last two weeks, not the workspace's maker. */
  offered: z.boolean(),
  /** The team charter, if there is one the reader may read. */
  charter: z.object({ documentId: uuid, title: z.string() }).nullable(),
  /** The last decisions made, newest first. */
  decisions: z.array(
    z.object({
      id: uuid,
      key: z.string(),
      title: z.string(),
      status: z.enum(DECISION_STATES),
      decidedAt: timestamp,
    }),
  ),
  /** The last retrospective held, with what the team said it would try next. */
  lastRetro: z
    .object({
      id: uuid,
      boardName: z.string(),
      subjectName: z.string(),
      createdAt: timestamp,
      tryNext: z.array(z.object({ id: uuid, body: z.string() })),
    })
    .nullable(),
  /** Open issues with nobody on them, on boards the reader may read, most pressing first. */
  unassigned: z.array(
    z.object({
      id: uuid,
      key: z.string(),
      title: z.string(),
      boardName: z.string(),
      priority: z.string(),
    }),
  ),
  /** Meetings still to come, soonest first. */
  meetings: z.array(z.object({ id: uuid, title: z.string(), nextStartsAt: timestamp })),
  /**
   * Handover notes from the last 60 days, newest first, each named as from
   * who wrote it: the name is read live, so "Deleted user" once erased.
   */
  handovers: z.array(
    z.object({ id: uuid, authorName: z.string(), body: z.string(), createdAt: timestamp }),
  ),
});

export type Holdings = z.infer<typeof holdings>;
export type NewcomerCatchUp = z.infer<typeof catchUp>;

export const handoverContracts = {
  'members.holdings': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/members/:userId/holdings',
    summary:
      'What a member holds here before they leave or are removed: their open issues, the decisions they own with a day to look again, and the meetings they organise. For the member, or an admin who may remove them.',
    params: subjectParams,
    response: holdings,
  }),
  'members.handover': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/members/:userId/handover',
    summary:
      'Hand on what a member holds, each piece to a teammate or to nobody, through the usual write paths, and post an optional handover note on the feed. Pieces the asker may not change, or that are no longer theirs, are skipped and reported.',
    params: subjectParams,
    body: z.object({
      issues: items,
      decisions: items,
      meetings: items,
      note: z
        .string()
        .max(HANDOVER_NOTE_MAX, `Keep the note to ${HANDOVER_NOTE_MAX} characters`)
        .transform((text) => withoutHiddenMarks(text).trim())
        .optional(),
    }),
    response: z.object({
      changed: z.object({
        issues: z.number().int(),
        decisions: z.number().int(),
        meetings: z.number().int(),
      }),
      skipped: z.array(
        z.object({
          kind: z.enum(HANDOVER_KINDS),
          id: z.string(),
          reason: z.enum(HANDOVER_SKIP_REASONS),
        }),
      ),
      /** The note's post on the feed, if one was written. */
      noteId: uuid.nullable(),
    }),
  }),
  'joining.catchUp': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/catch-up',
    summary:
      'Catching up as someone new: the team charter, the last decisions, the last retrospective’s Try next cards, open issues with nobody on them, meetings to come and handover notes from the last 60 days. Read only, as the reader may read each.',
    params: workspaceParams,
    response: catchUp,
  }),
} as const;
