import { z } from 'zod';
import { DECISION_STATES } from '../decisions.ts';
import { ISSUE_STATUSES } from '../domain.ts';
import { DUES_MARKS } from '../dues.ts';
import { uuid } from '../schemas.ts';
import { SERVICE_GOAL_MAX, SERVICE_GOAL_MIN } from '../service-hours.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * A welcome brief (X2) for someone new to a workspace or to a seat: built
 * from the record on each read, each part as the reader may read it, with
 * links and counts rather than prose. See `welcome-brief.ts`.
 */

const named = z.object({ id: uuid, title: z.string() });

const ownedIssue = z.object({
  id: uuid,
  key: z.string(),
  title: z.string(),
  status: z.enum(ISSUE_STATUSES),
});

const ownedDecision = z.object({
  id: uuid,
  key: z.string(),
  title: z.string(),
  status: z.enum(DECISION_STATES),
});

const brief = z.object({
  /** The team charter, if there is one the reader may read. */
  charter: z.object({ documentId: uuid, title: z.string() }).nullable(),
  /**
   * Seats the reader holds now or is about to, each with its binder and the
   * open work it owns that they may read; `isNew` while the term is new.
   */
  mySeats: z.array(
    z.object({
      id: uuid,
      name: z.string(),
      startsOn: z.string(),
      endsOn: z.string(),
      state: z.enum(['current', 'upcoming']),
      isNew: z.boolean(),
      binder: named.nullable(),
      owns: z.object({
        issues: z.array(ownedIssue),
        decisions: z.array(ownedDecision),
        documents: z.array(named),
      }),
      /**
       * Authority delegated to the seat and in force today (organization
       * mode): what, and up to what limit; empty for a guest or an agent.
       */
      delegations: z.array(z.object({ id: uuid, what: z.string(), limit: z.string().nullable() })),
    }),
  ),
  /** Decisions in force (decided, not replaced), newest first, with how much dissent each has. */
  decisions: z.array(
    z.object({
      id: uuid,
      key: z.string(),
      title: z.string(),
      decidedAt: timestamp,
      /** Objections and concerns recorded on it: a count, never who or what. */
      dissent: z.number().int(),
    }),
  ),
  /** Active boards the reader may read with open work on them, the busiest first. */
  boards: z.array(
    z.object({
      id: uuid,
      key: z.string(),
      name: z.string(),
      /** Open issues on it, in progress or review ones included. */
      open: z.number().int(),
      /** Of those, the ones in progress or in review. */
      inProgress: z.number().int(),
    }),
  ),
  /** Meetings still to come, soonest first. */
  meetings: z.array(z.object({ id: uuid, title: z.string(), nextStartsAt: timestamp })),
  /** Documents most people keep as a favourite, then the most lately changed. */
  documents: z.array(z.object({ id: uuid, title: z.string(), favourites: z.number().int() })),
  /** Seats in use and who holds each today; empty where seats are not offered. */
  seats: z.array(
    z.object({
      id: uuid,
      name: z.string(),
      holderId: uuid.nullable(),
      holderName: z.string().nullable(),
    }),
  ),
  /**
   * Dues periods in use (organization mode), newest first, each with the
   * reader's own mark only, and the paying seat to ask; empty for a guest,
   * an agent, or where seats are not offered. Never counts or notes.
   */
  dues: z.object({
    payingSeat: z.string().nullable(),
    periods: z.array(
      z.object({
        id: uuid,
        name: z.string(),
        amountMinor: z.number().int(),
        currency: z.string(),
        dueOn: z.string().nullable(),
        mine: z.object({ status: z.enum(DUES_MARKS), markedAt: timestamp }).nullable(),
      }),
    ),
  }),
  /**
   * The share of meetings the club asks each member to be at (organization
   * mode), a whole percentage; null when none is set, and for a guest, an
   * agent, or where seats are not offered, as with dues.
   */
  attendanceExpectation: z.number().int().min(1).max(100).nullable(),
  /**
   * The approved service hours the club asks each member to reach
   * (organization mode), in whole hours; null when none is set, and for a
   * guest, an agent, or where seats are not offered, as with dues.
   */
  serviceHoursGoal: z.number().int().min(SERVICE_GOAL_MIN).max(SERVICE_GOAL_MAX).nullable(),
  /**
   * The budgets in use whose days take in today (organization mode),
   * earliest first, each with its totals only, as every member reads them
   * on the Budget tab; never a request or who filed it. Empty for a guest,
   * an agent, or where seats are not offered, as with dues.
   */
  budgets: z.array(
    z.object({
      id: uuid,
      name: z.string(),
      startsOn: z.string(),
      endsOn: z.string(),
      currency: z.string(),
      plannedSpendingMinor: z.number().int(),
      /** Planned spending less committed and paid: below nothing once over. */
      remainingMinor: z.number().int(),
      plannedIncomeMinor: z.number().int(),
      collectedMinor: z.number().int(),
    }),
  ),
});

export type WelcomeBrief = z.infer<typeof brief>;

export const welcomeBriefContracts = {
  'joining.welcomeBrief': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/welcome-brief',
    summary:
      'A welcome brief for someone new here or new to a seat: the charter, decisions in force with their dissent counts, open work by board, meetings to come, key documents, who holds which seat, the reader’s own seats with their binders and owned work, and the dues in use with the reader’s own mark, the club’s attendance expectation, its service hours goal, and this term’s budgets with their totals. Read only, each part as the reader may read it.',
    params: workspaceParams,
    response: brief,
  }),
} as const;
