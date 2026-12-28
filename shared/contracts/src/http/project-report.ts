import { z } from 'zod';
import { DECISION_STATES } from '../decisions.ts';
import { ISSUE_STATUSES } from '../domain.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * A board's report (project report): what a team hands in or shares about
 * one board over a chosen period. Everything in it is the board's own,
 * read as the asker may read the board; nothing from another board.
 * Finished work is counted by label and by type, and people only as how
 * many took part: never a count per person, never a ranking.
 */

/** The oldest open issues the report names; the rest are only counted. */
export const REPORT_OPEN_SHOWN = 10;

/** Retrospectives in one report: one a week for a long board's life, with room. */
export const REPORT_RETROS_MAX = 100;

/** Decisions in one report. */
export const REPORT_DECISIONS_MAX = 200;

/** Cycles in one report. */
export const REPORT_CYCLES_MAX = 200;

const reportParams = workspaceParams.extend({ projectId: z.string() });

const count = z.number().int().nonnegative();

const projectReport = z.object({
  board: z.object({ id: uuid, key: z.string(), name: z.string(), createdAt: timestamp }),
  /** The period read, as asked or the board's life so far. */
  period: z.object({ from: timestamp, to: timestamp }),
  /** The board's cycle under way now, for the This cycle choice; null for none. */
  currentCycle: z
    .object({ id: uuid, name: z.string(), startsOn: z.string(), endsOn: z.string() })
    .nullable(),
  /** Every milestone of the board, in its order, with how its issues stand. */
  milestones: z.array(
    z.object({
      id: uuid,
      name: z.string(),
      targetOn: z.string().nullable(),
      total: count,
      done: count,
      /** Every one of its issues done (the cancelled left out), at least one. */
      finished: z.boolean(),
    }),
  ),
  /** Decisions about the board decided in the period, earliest first. */
  decisions: z.array(
    z.object({
      id: uuid,
      key: z.string(),
      title: z.string(),
      status: z.enum(DECISION_STATES),
      decidedAt: timestamp,
    }),
  ),
  /** Issues moved to done in the period: how many, by label and by type; people only as a number. */
  finished: z.object({
    total: count,
    /** How many different people the finished issues were assigned to. */
    people: count,
    byLabel: z.array(z.object({ name: z.string(), count })),
    byType: z.array(z.object({ name: z.string(), count })),
    /** Finished issues with no label, and with no type. */
    unlabelled: count,
    untyped: count,
  }),
  /** Cycles overlapping the period, earliest first. */
  cycles: z.array(
    z.object({
      id: uuid,
      name: z.string(),
      startsOn: z.string(),
      endsOn: z.string(),
      /** Its issues, the cancelled left out. */
      planned: count,
      finished: count,
    }),
  ),
  /** Retrospectives started in the period, earliest first, each with its Try next cards. */
  retros: z.array(
    z.object({
      id: uuid,
      subjectName: z.string(),
      createdAt: timestamp,
      closedAt: timestamp.nullable(),
      tryNext: z.array(z.object({ id: uuid, body: z.string() })),
    }),
  ),
  /** What is open now, whatever the period: how many, and the oldest few. */
  open: z.object({
    count,
    oldest: z.array(
      z.object({
        id: uuid,
        key: z.string(),
        title: z.string(),
        status: z.enum(ISSUE_STATUSES),
        createdAt: timestamp,
      }),
    ),
  }),
});

export type ProjectReport = z.infer<typeof projectReport>;

export const projectReportContracts = {
  'projects.report': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects/:projectId/report',
    summary:
      'A board’s report for a period (its life so far unless from and to are given): milestones, decisions made, issues finished counted by label and type, cycles planned against finished, retrospectives with their Try next cards, and what is open now. Never a count per person.',
    params: reportParams,
    query: z
      .object({
        from: z.iso.datetime({ offset: true }).optional(),
        to: z.iso.datetime({ offset: true }).optional(),
      })
      .refine(
        ({ from, to }) => !from || !to || new Date(from).getTime() <= new Date(to).getTime(),
        'The period must start before it ends',
      ),
    response: projectReport,
  }),
} as const;
