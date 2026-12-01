import { z } from 'zod';
import { TIME_ENTRY_MINUTES_MAX } from '../durations.ts';
import { dueDateSchema, uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Time logged on issues: how long, on which day, by whom, with a short
 * note. Seen by the workspace, as the issue is; logged by whoever may edit
 * issues; removed by whoever logged it or an admin.
 */

/** Entries an issue's page lists; its total counts them all. */
export const TIME_ENTRIES_SHOWN = 50;
/** Entries one export takes at most: a board's year of busy weeks. */
export const TIME_EXPORT_MAX = 5000;
/** The longest span one export covers. */
export const TIME_EXPORT_DAYS_MAX = 366;

const entry = z.object({
  id: uuid,
  userId: uuid,
  userName: z.string(),
  minutes: z.number().int().positive(),
  spentOn: z.string(),
  note: z.string().nullable(),
  createdAt: timestamp,
});

const issueTime = z.object({
  entries: z.array(entry),
  totalMinutes: z.number().int().nonnegative(),
  /** The asker's own part of the total. */
  mineMinutes: z.number().int().nonnegative(),
  /** Every entry, shown or not: past the latest few, the page says how many more. */
  entryCount: z.number().int().nonnegative(),
});

const issueParams = workspaceParams.extend({ issueId: z.string() });

export const timeEntryContracts = {
  'time.forIssue': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/issues/:issueId/time',
    summary: 'The time logged on an issue: the latest entries, the total, and the asker’s part.',
    params: issueParams,
    response: issueTime,
  }),
  'time.log': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/issues/:issueId/time',
    summary: 'Log time spent on an issue: minutes (a day at most), the day, and a short note.',
    params: issueParams,
    body: z.object({
      minutes: z.number().int().min(1).max(TIME_ENTRY_MINUTES_MAX),
      spentOn: dueDateSchema,
      note: z.string().trim().max(200).optional(),
    }),
    status: 201,
    response: issueTime,
  }),
  'time.forBoard': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects/:projectId/time',
    summary:
      'The time logged on a board’s issues between two days, oldest first, for an export: day, person, issue, minutes and note.',
    params: workspaceParams.extend({ projectId: z.string() }),
    query: z.object({ from: dueDateSchema, to: dueDateSchema }),
    response: z.object({
      entries: z.array(
        z.object({
          spentOn: z.string(),
          userName: z.string(),
          issueKey: z.string(),
          issueTitle: z.string(),
          minutes: z.number().int().positive(),
          note: z.string().nullable(),
        }),
      ),
      /** More than one export takes: the first ones are given, and this says so. */
      truncated: z.boolean(),
    }),
  }),
  'time.remove': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/time/:entryId',
    summary: 'Remove a time entry: whoever logged it, or an admin.',
    params: workspaceParams.extend({ entryId: z.string() }),
    status: 204,
    response: null,
  }),
} as const;
