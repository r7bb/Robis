import { z } from 'zod';
import { ISSUE_STATUSES } from '../domain.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * The week view (B8): the workspace's meetings as occurrences in a window,
 * and its issues due in that window, for anyone who may read both. The
 * browser sends the window, as only it knows where the viewer's week
 * begins, and lays everything out in the viewer's own zone.
 */

/** At most this long a window: a week, and a day either side for zones. */
export const WEEK_WINDOW_MAX_HOURS = 9 * 24;

const occurrence = z.object({
  meetingId: uuid,
  title: z.string(),
  startsAt: timestamp,
  durationMinutes: z.number().int(),
  /** Which week of a repeat, from 0. */
  week: z.number().int().nonnegative(),
  repeatCount: z.number().int().nullable(),
  /** Your answer, or null when you were not invited. */
  myResponse: z.enum(['pending', 'yes', 'no', 'maybe']).nullable(),
  /** Where to join it, an https link, or null for a meeting held in a room. */
  joinUrl: z.string().nullable(),
});

const dueIssue = z.object({
  id: uuid,
  key: z.string(),
  title: z.string(),
  status: z.enum(ISSUE_STATUSES),
  projectId: uuid,
  /** A calendar date, YYYY-MM-DD: due on that day wherever you are. */
  dueOn: z.string(),
});

/** A yearly date of the organization calendar (O7) on a day of the window. */
const orgDateOn = z.object({
  id: uuid,
  name: z.string(),
  /** The day it falls, YYYY-MM-DD. */
  on: z.string(),
  /** Its seat, or null for a date for everyone. */
  seatName: z.string().nullable(),
  /** Who holds the seat that day, or null when nobody does (or for everyone's date). */
  holderName: z.string().nullable(),
});

/**
 * A volunteer sign-up sheet (organization mode) held on a day of the window,
 * for a member who may sign up: never a guest or an agent.
 */
const signupSheetOn = z.object({
  id: uuid,
  title: z.string(),
  /** The day it is held, YYYY-MM-DD. */
  heldOn: z.string(),
  /** Closed to new sign-ups by an owner or admin. */
  closed: z.boolean(),
  /** The reader holds a place on one of its shifts (the waitlist is not a place). */
  mine: z.boolean(),
});

export const weekContracts = {
  'calendar.week': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/calendar',
    summary:
      "The workspace's meeting occurrences in a window of at most nine days, and the issues due, the organization calendar's yearly dates and the volunteer sign-up sheets on the dates it covers.",
    params: workspaceParams,
    query: z.object({
      from: z.iso.datetime({ offset: true }),
      to: z.iso.datetime({ offset: true }),
      /** The first and last calendar dates the viewer sees, for due issues. */
      firstDay: z.iso.date(),
      lastDay: z.iso.date(),
    }),
    response: z.object({
      meetings: z.array(occurrence),
      issues: z.array(dueIssue),
      /** The organization calendar's yearly dates falling on the dates it covers. */
      orgDates: z.array(orgDateOn),
      /**
       * The sign-up sheets held on the dates it covers, by day then title;
       * empty where seats are not offered, and for a guest or an agent.
       */
      signupSheets: z.array(signupSheetOn),
    }),
  }),
};
