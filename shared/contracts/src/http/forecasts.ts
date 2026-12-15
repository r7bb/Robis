import { z } from 'zod';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Forecasts: when a release's or a cycle's open work is likely to be done,
 * from how many issues its boards finished each week lately. Worked out
 * when asked (a Monte Carlo run over that history), never stored, for
 * anyone who may read the workspace's issues.
 */

/** How far back the history looks, at most: twelve weeks. */
export const FORECAST_WEEKS = 12;
/** Below this many weeks with anything finished there is no forecast, only the count. */
export const FORECAST_MIN_WEEKS = 3;
/** How many futures each forecast plays out. */
export const FORECAST_TRIALS = 2000;
/** A run still going after this many weeks counts as not finishing. */
export const FORECAST_HORIZON_WEEKS = 104;

export const FORECAST_STATES = ['forecast', 'too_little_history', 'nothing_open'] as const;
export type ForecastState = (typeof FORECAST_STATES)[number];

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const forecast = z.object({
  /** The asker's today, which the dates count from. */
  today: day,
  /** Open issues: neither done nor canceled. */
  remaining: z.number().int().nonnegative(),
  state: z.enum(FORECAST_STATES),
  /** Half the runs were done by this day; null with no forecast, or none done within two years. */
  likelyOn: day.nullable(),
  /** Eighty-five in a hundred were done by this day; null as above. */
  surelyOn: day.nullable(),
  /** The day the chance is for: a cycle's last day, or the day a release is aimed at. */
  by: day.nullable(),
  /** The share of runs done by `by`, 0 to 1; null with no forecast or no day still to come. */
  chance: z.number().min(0).max(1).nullable(),
  trials: z.literal(FORECAST_TRIALS),
  history: z.object({
    /** The start of the first week below. */
    since: timestamp,
    /** Issues finished on those boards each seven days, oldest first; the last is the last seven days. */
    throughput: z.array(z.number().int().nonnegative()).max(FORECAST_WEEKS),
    /** Of those weeks, how many finished anything. */
    weeksWithDone: z.number().int().nonnegative(),
    minWeeks: z.literal(FORECAST_MIN_WEEKS),
    /** The boards counted, by name. */
    boards: z.array(z.string()),
  }),
});

const timeZoneQuery = z.object({ timeZone: z.string().max(64).optional() });

export const forecastContracts = {
  'releases.forecast': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/releases/:releaseId/forecast',
    summary:
      'When a release’s open issues are likely to be done: the days half and 85 in 100 of 2,000 simulated futures finish by, drawn from how many issues its boards finished each week over up to twelve weeks, and the chance of being done by the day it is aimed at.',
    params: workspaceParams.extend({ releaseId: z.string() }),
    query: timeZoneQuery,
    response: z.object({ forecast }),
  }),
  'cycles.forecast': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/cycles/:cycleId/forecast',
    summary:
      'The chance a cycle’s open issues are done by its last day, and the days they are likely and almost surely done by, from how many issues its board finished each week over up to twelve weeks.',
    params: workspaceParams.extend({ cycleId: z.string() }),
    query: timeZoneQuery,
    response: z.object({ forecast }),
  }),
} as const;
