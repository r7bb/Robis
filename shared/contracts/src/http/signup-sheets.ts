import { z } from 'zod';
import { withoutHiddenMarks } from '../hidden-marks.ts';
import { dueDateSchema, uuid } from '../schemas.ts';
import { quartersOfHours } from '../service-hours.ts';
import {
  minutesOfTime,
  SIGNUP_CREDIT_MAX,
  SIGNUP_LABEL_MAX,
  SIGNUP_NOTE_MAX,
  SIGNUP_PLACE_MAX,
  SIGNUP_RECENT_DAYS,
  SIGNUP_SHIFTS_MAX,
  SIGNUP_SHIFTS_MIN,
  SIGNUP_SPOTS_MAX,
  SIGNUP_SPOTS_MIN,
  SIGNUP_TITLE_MAX,
} from '../signup-sheets.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Volunteer sign-up sheets (organization mode): an owner or admin makes a
 * sheet for an event on a day, with shifts; every member signs up for a
 * shift, or joins its waitlist when it is full, while the sheet is open
 * and its day has not passed. After the day an owner or admin credits the
 * hours of those who showed up to the service hours record. Every route
 * needs `reimbursement:file` (members and up, never a guest or an agent).
 * Ids in paths stay plain strings: one that is not here is a 404.
 */

/** Text as written, without hidden marks, trimmed; blank is refused. */
const requiredText = (max: number, missing: string) =>
  z
    .string()
    .trim()
    .min(1, missing)
    .max(max, `Keep it to ${max} characters`)
    .transform((text) => withoutHiddenMarks(text).trim())
    .pipe(z.string().min(1, missing));

/** Optional text as written, without hidden marks: trimmed, and blank means none. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it to ${max} characters`)
    .transform((text) => withoutHiddenMarks(text).trim() || null)
    .nullable();

/** A time of day, "HH:MM" on a 24 hour clock. */
const timeOfDay = z
  .string()
  .refine((time) => minutesOfTime(time) !== null, 'Use a time such as 09:30');

/** Hours credited for a shift, in quarter steps from a quarter of an hour to 24. */
const hours = z
  .number()
  .refine((value) => quartersOfHours(value) !== null, 'Use quarter hours from 0.25 to 24');

const shiftInput = z
  .object({
    /** On an edit, the shift being kept; left out for a new one. */
    id: z.string().optional(),
    label: requiredText(SIGNUP_LABEL_MAX, 'Name the shift'),
    startsAt: timeOfDay.nullable().optional(),
    endsAt: timeOfDay.nullable().optional(),
    spots: z.number().int().min(SIGNUP_SPOTS_MIN).max(SIGNUP_SPOTS_MAX),
    hours,
  })
  .refine(({ startsAt, endsAt }) => !startsAt === !endsAt, {
    message: 'Give a start and an end, or neither',
    path: ['endsAt'],
  })
  .refine(
    ({ startsAt, endsAt }) =>
      !startsAt || !endsAt || (minutesOfTime(endsAt) ?? 0) > (minutesOfTime(startsAt) ?? 0),
    { message: 'End after the start', path: ['endsAt'] },
  );

const sheetInput = z.object({
  title: requiredText(SIGNUP_TITLE_MAX, 'Give the sheet a title'),
  /** The day of the event: today or later (UTC). */
  heldOn: dueDateSchema,
  place: optionalText(SIGNUP_PLACE_MAX).optional(),
  note: optionalText(SIGNUP_NOTE_MAX).optional(),
  /** In the order they are shown. */
  shifts: z.array(shiftInput).min(SIGNUP_SHIFTS_MIN).max(SIGNUP_SHIFTS_MAX),
});

/** Someone on a shift, as the sheet shows them. */
const person = z.object({ id: uuid, name: z.string(), username: z.string() });

const shift = z.object({
  id: uuid,
  label: z.string(),
  /** "HH:MM", or null for a shift without times. */
  startsAt: z.string().nullable(),
  endsAt: z.string().nullable(),
  spots: z.number().int(),
  /** Hours credited to each person who showed up. */
  hours: z.number(),
  /** Places taken, and how many wait for one. */
  taken: z.number().int(),
  waiting: z.number().int(),
  /**
   * Who has a place, in the order they signed up. `signupId` and
   * `credited` are for owners and admins, who credit hours; null for
   * everyone else.
   */
  people: z.array(person.extend({ signupId: uuid.nullable(), credited: z.boolean().nullable() })),
  /** For owners and admins: who waits, first in line first. Empty for everyone else. */
  waitlist: z.array(person),
  /** The reader's own sign-up on this shift, with their place in line when they wait. */
  mine: z
    .object({
      status: z.enum(['taken', 'waiting']),
      /** 1 for first in line; null when they have a place. */
      place: z.number().int().nullable(),
      credited: z.boolean(),
    })
    .nullable(),
});

const sheet = z.object({
  id: uuid,
  title: z.string(),
  heldOn: z.string(),
  place: z.string().nullable(),
  note: z.string().nullable(),
  closedAt: timestamp.nullable(),
  /** Taking sign-ups now: not closed, and its day has not passed (UTC). */
  open: z.boolean(),
  /** Its day has come (UTC), so its hours may be credited. */
  held: z.boolean(),
  createdAt: timestamp,
  shifts: z.array(shift),
});

const sheetParams = workspaceParams.extend({ sheetId: z.string() });
const shiftParams = sheetParams.extend({ shiftId: z.string() });

export const signupSheetContracts = {
  'signupSheets.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/signup-sheets',
    summary: `Sign-up sheets whose day is to come or passed in the last ${SIGNUP_RECENT_DAYS} days, soonest first, with each shift’s places, who has one, and your own place. Owners and admins also see each waitlist.`,
    params: workspaceParams,
    response: z.object({
      /** Whether the reader makes sheets and credits hours: an owner or admin. */
      mayKeep: z.boolean(),
      /** Today as the server counts it (UTC), which says when a day has passed. */
      today: z.string(),
      sheets: z.array(sheet),
    }),
  }),
  'signupSheets.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/signup-sheets',
    summary:
      'Make a sign-up sheet: a title, the day (today or later), a place and a note if wanted, and 1 to 20 shifts, each with a label, a start and end time if wanted, 1 to 200 places and the hours it credits. Owners and admins.',
    params: workspaceParams,
    body: sheetInput,
    status: 201,
    response: z.object({ sheet }),
  }),
  'signupSheets.update': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/signup-sheets/:sheetId',
    summary:
      'Change a sheet and its shifts. A shift kept names its id; one left out is removed, unless someone signed up for it. Places never shrink below those taken; more places move the waitlist up. Owners and admins.',
    params: sheetParams,
    body: sheetInput,
    response: z.object({ sheet }),
  }),
  'signupSheets.close': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/signup-sheets/:sheetId/close',
    summary: 'Close a sheet to new sign-ups and leaving. Owners and admins.',
    params: sheetParams,
    response: z.object({ sheet }),
  }),
  'signupSheets.reopen': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/signup-sheets/:sheetId/reopen',
    summary: 'Open a closed sheet to sign-ups again. Owners and admins.',
    params: sheetParams,
    response: z.object({ sheet }),
  }),
  'signupSheets.delete': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/signup-sheets/:sheetId',
    summary:
      'Delete a sheet nobody has signed up for; one with sign-ups is closed instead. Owners and admins.',
    params: sheetParams,
    status: 204,
    response: null,
  }),
  'signupSheets.join': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/signup-sheets/:sheetId/shifts/:shiftId/signup',
    summary:
      'Sign up for a shift, or join its waitlist when it is full, while the sheet is open. Once a shift; never two whose times overlap on one sheet.',
    params: shiftParams,
    response: z.object({ sheet }),
  }),
  'signupSheets.leave': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/signup-sheets/:sheetId/shifts/:shiftId/signup',
    summary:
      'Leave a shift, or its waitlist, while the sheet is open. The first on the waitlist moves up into a place you leave, and is told.',
    params: shiftParams,
    response: z.object({ sheet }),
  }),
  'signupSheets.credit': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/signup-sheets/:sheetId/credit',
    summary:
      'Once its day has come: credit the hours of those who showed up, as approved service hours. Names sign-ups with a place; each is credited once, and a repeat changes nothing. Owners and admins.',
    params: sheetParams,
    body: z.object({ signupIds: z.array(uuid).min(1).max(SIGNUP_CREDIT_MAX) }),
    response: z.object({
      /** How many sign-ups this credit added hours for. */
      credited: z.number().int(),
      sheet,
    }),
  }),
  'signupSheets.mine': contract({
    method: 'GET',
    path: '/me/signup-shifts',
    summary:
      'The sign-up shifts you hold a place on (never a waitlist) on your day and the day after, in every workspace you are in, by day and then start time. An agent holds none.',
    // The day comes from the browser, which knows where its day begins.
    query: z.object({ on: dueDateSchema }),
    response: z.object({
      shifts: z.array(
        z.object({
          signupId: uuid,
          workspaceId: uuid,
          workspaceName: z.string(),
          sheetId: uuid,
          sheetTitle: z.string(),
          /** The sheet's day. */
          heldOn: z.string(),
          place: z.string().nullable(),
          label: z.string(),
          /** "HH:MM", or null for a shift without times. */
          startsAt: z.string().nullable(),
          endsAt: z.string().nullable(),
          /** 0 on the day asked about, 1 the day after. */
          daysAway: z.number().int(),
        }),
      ),
    }),
  }),
};
