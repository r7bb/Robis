import { z } from 'zod';
import { CHECKIN_EVERY_WEEKS_MAX, CHECKIN_EVERY_WEEKS_MIN } from '../checkins.ts';
import { uuid } from '../schemas.ts';
import {
  SCHEDULE_CHANGES,
  SYLLABUS_ITEMS_MAX,
  SYLLABUS_KINDS,
  SYLLABUS_PROBLEMS,
  SYLLABUS_TEXT_MAX,
} from '../syllabus.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * A course's schedule from its syllabus (`syllabus.ts`): its instructors
 * paste one, check it and publish it; each linked team's owners or admins
 * see it and choose to add it to a board of theirs and to their check ins.
 * An instructor never writes into a team: the team adds, or does not.
 */

const courseParams = z.object({ courseId: uuid });

const entry = z.object({ on: z.iso.date(), kind: z.enum(SYLLABUS_KINDS), title: z.string() });

/**
 * The check in rhythm the schedule's rounds become: a team's rounds open
 * every few weeks on one weekday from a first day, not on a list of days.
 * `exact` says whether that lands on every date given.
 */
const checkinPlan = z.object({
  since: z.iso.date(),
  weekday: z.number().int().min(0).max(6),
  everyWeeks: z.number().int().min(CHECKIN_EVERY_WEEKS_MIN).max(CHECKIN_EVERY_WEEKS_MAX),
  exact: z.boolean(),
});

const published = z.object({
  version: z.number().int().positive(),
  publishedAt: timestamp,
  items: z.array(entry).max(SYLLABUS_ITEMS_MAX),
  checkins: checkinPlan.nullable(),
});

const scheduleText = z.object({
  /** One item a line: a date, then its title; Check in lines are rounds. */
  text: z.string().max(SYLLABUS_TEXT_MAX),
});

const reading = z.object({
  items: z.array(entry.extend({ line: z.number().int().positive() })),
  problems: z.array(
    z.object({ line: z.number().int().positive(), problem: z.enum(SYLLABUS_PROBLEMS) }),
  ),
  checkins: checkinPlan.nullable(),
});

const teamView = z.object({
  /** The linked course's schedule, or null when it has none or the team is on no course. */
  schedule: published
    .extend({ course: z.object({ name: z.string(), term: z.string() }) })
    .nullable(),
  /** The version this team added, and when; null if it never added one. */
  added: z.object({ version: z.number().int().positive(), addedAt: timestamp }).nullable(),
  /** Whether the reader may add it: an owner or admin, as a person. */
  mayAdd: z.boolean(),
  /**
   * With a board asked for: what adding would do to each of the schedule's
   * milestones there. A milestone of the same name is moved to the
   * schedule's day; nothing on the board is ever removed.
   */
  board: z
    .array(
      z.object({
        title: z.string(),
        on: z.iso.date(),
        change: z.enum(SCHEDULE_CHANGES),
        from: z.iso.date().nullable(),
      }),
    )
    .nullable(),
});

export const courseScheduleContracts = {
  'courses.schedule.get': contract({
    method: 'GET',
    path: '/courses/:courseId/schedule',
    summary:
      'The course’s published schedule, if any, and how many linked teams have added this version.',
    params: courseParams,
    response: z.object({
      schedule: published.nullable(),
      teams: z.object({
        linked: z.number().int().nonnegative(),
        added: z.number().int().nonnegative(),
      }),
    }),
  }),
  'courses.schedule.preview': contract({
    method: 'POST',
    path: '/courses/:courseId/schedule/preview',
    summary:
      'Read a schedule without keeping it: its items in date order, problems by line, and the check in rhythm its rounds become.',
    params: courseParams,
    body: scheduleText,
    response: reading,
  }),
  'courses.schedule.publish': contract({
    method: 'PUT',
    path: '/courses/:courseId/schedule',
    summary:
      'Publish the schedule, replacing the one before (its version counts up). Refused with any problem. Teams see it and choose whether to add it; nothing in a team changes until they do.',
    params: courseParams,
    body: scheduleText,
    response: z.object({ schedule: published }),
  }),

  'course.schedule.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/course/schedule',
    summary:
      'For the team: its course’s published schedule, the version it added, and, with a board, what adding would do to that board’s milestones.',
    params: workspaceParams,
    query: z.object({ projectId: uuid.optional() }),
    response: teamView,
  }),
  'course.schedule.add': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/course/schedule',
    summary:
      'An owner or admin adds the course’s schedule: its milestones to a board of the team’s (same name moves, none removed) and its check in rhythm. Adding a version already added changes nothing; a version that changed meanwhile is refused.',
    params: workspaceParams,
    body: z.object({
      projectId: uuid,
      /** The version the person saw before adding. */
      version: z.number().int().positive(),
      /** The clock rounds open on if check ins were off; one already set is kept. */
      timeZone: z.string().max(64).optional(),
    }),
    response: teamView,
  }),
} as const;
