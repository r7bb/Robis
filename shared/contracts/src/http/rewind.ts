import { z } from 'zod';
import { ISSUE_STATUSES } from '../domain.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Rewind (R4): a board as it was at a past moment, rebuilt from the audit
 * trail, with whether the stretch of the trail it was rebuilt from
 * verifies. Read as the board is read now: a board the reader may not read
 * is the same 404 as one that does not exist.
 */

/** The longest period one changes request may cover, in days. */
const REWIND_CHANGES_DAYS_MAX = 3660;

const rewindParams = workspaceParams.extend({ projectId: z.string() });

/** A value as the trail recorded it: an id, a day, a position. */
const recorded = z.string().nullable().optional();
const count = z.number().int().nonnegative();
const seq = z.number().int().nonnegative();

const rewindAssignee = z
  .discriminatedUnion('kind', [
    z.object({ kind: z.literal('person'), id: z.string() }),
    // Named by an event whose personal fields were since erased.
    z.object({ kind: z.literal('former') }),
  ])
  .nullable()
  .optional();

/** One issue on the board at that moment; a field left out is one the trail does not know. */
const rewindCard = z.object({
  id: uuid,
  key: z.string().nullable(),
  title: z.string().nullable(),
  inTriage: z.boolean(),
  status: z.enum(ISSUE_STATUSES).optional(),
  stateId: recorded,
  priority: z.string().optional(),
  assignee: rewindAssignee,
  delegateId: recorded,
  dueOn: recorded,
  estimateMinutes: z.number().nullable().optional(),
  estimatePoints: z.number().nullable().optional(),
  cycleId: recorded,
  milestoneId: recorded,
  releaseId: recorded,
  parentId: recorded,
  typeId: recorded,
  position: recorded,
  labels: z.array(z.string()).optional(),
});

const knownFrom = z.object({
  title: timestamp.optional(),
  status: timestamp.optional(),
  stateId: timestamp.optional(),
  priority: timestamp.optional(),
  assigneeId: timestamp.optional(),
  delegateId: timestamp.optional(),
  dueOn: timestamp.optional(),
  estimateMinutes: timestamp.optional(),
  estimatePoints: timestamp.optional(),
  cycleId: timestamp.optional(),
  milestoneId: timestamp.optional(),
  releaseId: timestamp.optional(),
  parentId: timestamp.optional(),
  typeId: timestamp.optional(),
  position: timestamp.optional(),
  labels: timestamp.optional(),
});

/**
 * Whether the trail the board was rebuilt from verifies. Workspace-wide
 * facts (how many events were walked, where in the workspace's trail a
 * break is) go only to readers of the audit trail; anyone else sees the
 * verdict, this board's own event count, and a break named only when it
 * is one of this board's events.
 */
const verification = z.object({
  /** True when every event checked is there, unchanged and linked. */
  ok: z.boolean(),
  /**
   * True when the whole stretch the board was rebuilt from was checked;
   * false when only its newest events were (a long stretch is checked in
   * part), so `ok` speaks for those only.
   */
  complete: z.boolean(),
  /** Events of the workspace's trail checked, for readers of the audit trail; otherwise null. */
  checked: count.nullable(),
  /** This board's events up to the moment shown. */
  boardEvents: count,
  /** The first event that did not verify, or null; its seq and id are null when not shown. */
  broken: z
    .object({
      seq: seq.nullable(),
      eventId: uuid.nullable(),
      reason: z.string(),
      detail: z.string(),
    })
    .nullable(),
});

const rewindBoard = z.object({
  board: z.object({ id: uuid, key: z.string(), name: z.string() }),
  /** The moment shown: the one asked for, or now if that is still ahead. */
  at: timestamp,
  /**
   * The stretch of the workspace's trail verified, for readers of the
   * audit trail; null for anyone else, or before the trail's first event.
   */
  range: z.object({ fromSeq: seq, toSeq: seq }).nullable(),
  /**
   * The daily snapshot the replay went on from, if one was used; the event
   * it was built up to only for readers of the audit trail.
   */
  snapshot: z.object({ day: z.string(), builtFromSeq: seq.nullable() }).nullable(),
  verify: verification,
  /** From when the trail knows each field on this board. */
  knownFrom,
  /** The board's issues at that moment, never those then in triage. */
  issues: z.array(rewindCard),
});

const rewindChanges = z.object({
  from: timestamp,
  to: timestamp,
  /** Days (UTC) with at least one change to the board, oldest first. */
  days: z.array(z.object({ day: z.string(), count })),
});

const DAY_MS = 86_400_000;

export const rewindContracts = {
  'projects.rewind': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects/:projectId/rewind',
    summary:
      'A board as it was at a past moment, rebuilt from the audit trail: its issues, their columns, titles and the fields the trail recorded, from when each is known, and whether the trail it was rebuilt from verifies.',
    params: rewindParams,
    query: z.object({ at: z.iso.datetime({ offset: true }) }),
    response: rewindBoard,
  }),
  'projects.rewindChanges': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects/:projectId/rewind/changes',
    summary:
      'How many changes a board had each day (UTC) of a period, for Rewind’s timeline: its life so far unless from and to are given.',
    params: rewindParams,
    query: z
      .object({
        from: z.iso.datetime({ offset: true }).optional(),
        to: z.iso.datetime({ offset: true }).optional(),
      })
      .refine(
        ({ from, to }) => !from || !to || new Date(from).getTime() <= new Date(to).getTime(),
        'The period must start before it ends',
      )
      .refine(
        ({ from, to }) =>
          !from ||
          !to ||
          new Date(to).getTime() - new Date(from).getTime() <= REWIND_CHANGES_DAYS_MAX * DAY_MS,
        `A period of at most ${REWIND_CHANGES_DAYS_MAX} days`,
      ),
    response: rewindChanges,
  }),
} as const;
