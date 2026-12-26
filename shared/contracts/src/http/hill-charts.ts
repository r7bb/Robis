import { z } from 'zod';
import { HILL_MAX, HILL_MIN, HILL_SUBJECT_KINDS } from '../hill-chart.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Hill charts: a board's milestones (or, with none, its open parent issues)
 * as dots on a hill, uphill while being figured out, downhill while being
 * made. Read by anyone who may read the board; moved by anyone who may
 * edit its issues. Every move is kept, for the week-ago ghost and the
 * history. Ids in paths stay plain strings: one that is not here is a 404.
 */

const kind = z.enum(HILL_SUBJECT_KINDS);

/** One dot: what it stands for, where it is, and where it was a week ago. */
const subject = z.object({
  id: uuid,
  kind,
  name: z.string(),
  /** An issue's key, `WEB-4`; null for a milestone. */
  key: z.string().nullable(),
  /** Where it is now, 0 to 100; null until someone places it. */
  position: z.number().int().nullable(),
  movedAt: timestamp.nullable(),
  /** Who moved it last, by name; null when not placed, or their account is gone. */
  movedByName: z.string().nullable(),
  /** Where it was seven days ago; null when it was not on the hill then. */
  weekAgo: z.number().int().nullable(),
});

/** One saved move, newest first. */
const move = z.object({
  subjectId: uuid,
  kind,
  name: z.string(),
  position: z.number().int(),
  movedAt: timestamp,
  movedByName: z.string().nullable(),
});

const hill = z.object({
  /** What the dots stand for on this board: its milestones, or its open parent issues. */
  kind,
  subjects: z.array(subject),
  history: z.array(move),
});

const projectParams = workspaceParams.extend({ projectId: z.string() });

export const hillChartContracts = {
  'hillCharts.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects/:projectId/hill',
    summary:
      'The board’s hill: each milestone (or, with none, each open parent issue) with where it stands from 0 to 100, where it stood a week ago, and the latest moves.',
    params: projectParams,
    response: hill,
  }),
  'hillCharts.move': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/hill',
    summary:
      'Place one of the board’s milestones or open parent issues on its hill. Each move is kept; one to where it already stands changes nothing.',
    params: projectParams,
    body: z.object({
      kind,
      subjectId: uuid,
      position: z.number().int().min(HILL_MIN).max(HILL_MAX),
    }),
    status: 201,
    response: hill,
  }),
} as const;
