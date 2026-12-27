import { z } from 'zod';
import {
  CONTRIBUTION_CATEGORIES,
  CONTRIBUTION_MIN_COUNT,
  CONTRIBUTION_VERIFY_RANGE_MAX,
} from '../contribution.ts';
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
  /** The first day, on the clock of `timeZone`. */
  from: day.optional(),
  /** The last day, on the clock of `timeZone`, included. */
  to: day.optional(),
  /**
   * The IANA zone whose midnights the days run between: the reader's own,
   * as the rest of Robis counts days. UTC if left out; 400 bad_time_zone
   * for a zone the server does not know.
   */
  timeZone: z.string().max(64).optional(),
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

const categoryName = z.enum(CONTRIBUTION_CATEGORIES);

const category = z.object({
  category: categoryName,
  /** Null below the ten rule: the events are listed instead of counted. */
  count: z.number().int().nonnegative().nullable(),
  /** The events, newest first: all of them below the ten, the newest hundred from it. */
  items: z.array(item),
  more: z.boolean(),
  /**
   * Documents: true when the person wrote in more documents not yet folded
   * than one request replays, so some of the newest writing is left out.
   * False for every other category.
   */
  partial: z.boolean(),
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
  /**
   * The zone the days were counted in. Documents and time logged are kept
   * by the date they fall on, so they keep to the same dates in any zone.
   */
  timeZone: z.string(),
  minCount: z.literal(CONTRIBUTION_MIN_COUNT),
  categories: z.array(category),
});

/** An audit sequence number, kept to what a number holds exactly. */
const seq = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);

const range = z.object({
  fromSeq: seq,
  toSeq: seq,
  toHash: z.string(),
});

export const contributionContracts = {
  'contribution.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/contribution',
    summary:
      "One person's contribution record for a period (whole days on the clock of timeZone, UTC if none): counts per category with the events behind them, below ten events the list alone. Your own, or a teammate's with contribution:read_team. Worked out when asked, never stored.",
    params: workspaceParams,
    query: recordQuery,
    response: record,
  }),
  'contribution.export': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/contribution/export',
    summary:
      'The same record as a file, naming the stretch of the audit trail it was built from and the chain head at that moment, to check later with contribution/verify, and a SHA-256 digest of the record to recompute. The check covers the categories in audit.covers (their events are audit events); the others come from tables that can change and are not covered. The digest is not a signature.',
    params: workspaceParams,
    query: recordQuery,
    response: z.object({
      format: z.literal('robis-contribution'),
      version: z.literal(1),
      builtAt: timestamp,
      workspaceId: uuid,
      record,
      /**
       * SHA-256 of the record's canonical JSON (keys in order). A check
       * recomputes it to see whether the record in a file was changed since
       * it was downloaded. It is not a signature: whoever edits the file can
       * write a new one.
       */
      digest: z.object({
        algorithm: z.literal('sha256'),
        value: z.string().regex(/^[0-9a-f]{64}$/),
      }),
      audit: z.object({
        /**
         * The categories whose events are audit events in the range, so the
         * check covers them; the rest are read from tables that can change
         * and the check says nothing about them.
         */
        covers: z.array(categoryName),
        notCovered: z.array(categoryName),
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
    summary: `Check a stretch of the audit trail a record names: every event present, unchanged and linked, ending where it did. Names the first event that is not, by its sequence number and a reason (with its id and the detail for those who may read the audit trail). At most ${CONTRIBUTION_VERIFY_RANGE_MAX} events past the first, ending at or before the chain's head: 400 range_too_large or bad_range otherwise.`,
    params: workspaceParams,
    query: z.object({
      fromSeq: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER),
      toSeq: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER),
      toHash: z.string().regex(/^[0-9a-f]{64}$/),
    }),
    response: z.object({
      ok: z.boolean(),
      checked: z.number().int(),
      broken: z
        .object({
          seq: z.number().int(),
          /** Only for those who may read the audit trail; null for everyone else. */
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
          /** In words; only for those who may read the audit trail, null for everyone else. */
          detail: z.string().nullable(),
        })
        .nullable(),
    }),
  }),
};
