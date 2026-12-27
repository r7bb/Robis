import { z } from 'zod';
import { CONTRIBUTION_CATEGORIES, CONTRIBUTION_MIN_COUNT } from '../contribution.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Contribution records (Milestone C): one person's record for a period,
 * the same record as a file that names the stretch of the audit trail it
 * was built from, and a check of that stretch.
 */

const day = z.iso.date();

/** Whose record and for which days; yours and the last 30 days if left out. */
const recordQuery = z.object({
  user: uuid.optional(),
  /** The first day, UTC. */
  from: day.optional(),
  /** The last day, UTC, included. */
  to: day.optional(),
});

/** What an event is about, to open it. */
const ref = z.discriminatedUnion('type', [
  z.object({ type: z.literal('issue'), id: uuid, key: z.string(), title: z.string() }),
  z.object({ type: z.literal('document'), id: uuid, title: z.string() }),
  z.object({ type: z.literal('meeting'), id: uuid, title: z.string() }),
  z.object({ type: z.literal('thread'), id: uuid, spaceId: uuid, title: z.string() }),
  /** An ask in chat: never its words or its room's name, only where it is. */
  z.object({ type: z.literal('ask'), channelId: uuid, messageId: uuid }),
  /** A decision, as the trail names it. */
  z.object({ type: z.literal('decision'), id: uuid, title: z.string().nullable() }),
]);

/** One event behind a count. */
const item = z.object({
  at: timestamp,
  /**
   * What happened, where a category holds more than one kind: a review's
   * `comment`, `moved` or `approved`; a decision's action; an answer's
   * `thread` or `ask`. Null where there is one kind.
   */
  kind: z.string().nullable(),
  ref,
  /** Documents: the characters put in and taken out, as the editor counts them. */
  written: z
    .object({ inserted: z.number().int().nonnegative(), removed: z.number().int().nonnegative() })
    .nullable(),
  /** Time logged: the minutes, as the person logged them. */
  minutes: z.number().int().positive().nullable(),
});

const category = z.object({
  category: z.enum(CONTRIBUTION_CATEGORIES),
  /** Null below the ten rule: the events are listed instead of counted. */
  count: z.number().int().nonnegative().nullable(),
  /** The events, newest first: all of them below the ten, the newest hundred from it. */
  items: z.array(item),
  more: z.boolean(),
  /**
   * Documents and time, from the ten: the characters put in and taken out,
   * or the minutes logged, over every event. Null otherwise.
   */
  total: z
    .object({
      inserted: z.number().int().nonnegative(),
      removed: z.number().int().nonnegative(),
      minutes: z.number().int().nonnegative(),
    })
    .nullable(),
});

const record = z.object({
  user: z.object({ id: uuid, name: z.string() }),
  from: day,
  to: day,
  minCount: z.literal(CONTRIBUTION_MIN_COUNT),
  categories: z.array(category),
});

const range = z.object({
  fromSeq: z.number().int().positive(),
  toSeq: z.number().int().positive(),
  toHash: z.string(),
});

export const contributionContracts = {
  'contribution.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/contribution',
    summary:
      "One person's contribution record for a period (whole UTC days): counts per category with the events behind them, below ten events the list alone. Your own, or a teammate's with contribution:read_team. Worked out when asked, never stored.",
    params: workspaceParams,
    query: recordQuery,
    response: record,
  }),
  'contribution.export': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/contribution/export',
    summary:
      'The same record as a file, naming the stretch of the audit trail it was built from and the chain head at that moment, to check later with contribution/verify.',
    params: workspaceParams,
    query: recordQuery,
    response: z.object({
      format: z.literal('robis-contribution'),
      version: z.literal(1),
      builtAt: timestamp,
      workspaceId: uuid,
      record,
      audit: z.object({
        /** The events recorded in the period; null when there were none. */
        range: range.nullable(),
        /** The newest event when the record was built; null for an empty trail. */
        head: z.object({ seq: z.number().int().positive(), hash: z.string() }).nullable(),
      }),
    }),
  }),
  'contribution.verify': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/contribution/verify',
    summary:
      'Check a stretch of the audit trail a record names: every event present, unchanged and linked, ending where it did. Names the first event that is not.',
    params: workspaceParams,
    query: z.object({
      fromSeq: z.coerce.number().int().positive(),
      toSeq: z.coerce.number().int().positive(),
      toHash: z.string().regex(/^[0-9a-f]{64}$/),
    }),
    response: z.object({
      ok: z.boolean(),
      checked: z.number().int(),
      broken: z
        .object({
          seq: z.number().int(),
          eventId: z.string().nullable(),
          reason: z.enum([
            'missing',
            'altered',
            'relinked',
            'truncated',
            'downgraded',
            'unverifiable',
            'unsigned',
          ]),
          detail: z.string(),
        })
        .nullable(),
    }),
  }),
};
