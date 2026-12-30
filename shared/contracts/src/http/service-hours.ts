import { z } from 'zod';
import { withoutHiddenMarks } from '../hidden-marks.ts';
import { dueDateSchema, uuid } from '../schemas.ts';
import {
  quartersOfHours,
  SERVICE_GOAL_MAX,
  SERVICE_GOAL_MIN,
  SERVICE_HOURS_STATUSES,
  SERVICE_NOTE_MAX,
  SERVICE_REASON_MAX,
  SERVICE_WHAT_MAX,
} from '../service-hours.ts';
import { dayRange } from './attendance.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * The service hours record (organization mode): each member logs their
 * own volunteer hours (a day, how long, what they did) and an owner or
 * admin approves or declines each. Hours an owner or admin logs for
 * themselves count at once. Every route needs `reimbursement:file`
 * (members and up, never a guest or an agent). Owners and admins read
 * everyone's; every other member reads only their own. Owners and admins
 * may set the workspace's service hours goal, which everyone who reads the
 * record reads too. Ids in paths stay plain strings: one that is not here
 * is a 404.
 */

/** Text as written, without hidden marks, trimmed; blank is refused. */
const what = z
  .string()
  .trim()
  .min(1, 'Say what you did')
  .max(SERVICE_WHAT_MAX, `Keep it to ${SERVICE_WHAT_MAX} characters`)
  .transform((text) => withoutHiddenMarks(text).trim())
  .pipe(z.string().min(1, 'Say what you did'));

/** Optional text as written, without hidden marks: trimmed, and blank means none. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it to ${max} characters`)
    .transform((text) => withoutHiddenMarks(text).trim() || null)
    .nullable();

/** Hours in quarter steps, from a quarter of an hour to 24. */
const hours = z
  .number()
  .refine((value) => quartersOfHours(value) !== null, 'Use quarter hours from 0.25 to 24');

const status = z.enum(SERVICE_HOURS_STATUSES);

/**
 * The service hours goal: the approved hours each member is asked to
 * reach, in whole hours from `SERVICE_GOAL_MIN` to `_MAX`; null when none
 * is set.
 */
const goal = z
  .number()
  .int('Use a whole number of hours')
  .min(SERVICE_GOAL_MIN, `Use ${SERVICE_GOAL_MIN} or more`)
  .max(SERVICE_GOAL_MAX, `Use ${SERVICE_GOAL_MAX} or less`)
  .nullable();

/** A person as the record shows them; `name` is null once their account has gone. */
const person = z.object({ id: uuid.nullable(), name: z.string().nullable() });

const entry = z.object({
  id: uuid,
  member: z.object({ id: uuid, name: z.string(), username: z.string() }),
  /** The day the service was given. */
  servedOn: z.string(),
  hours: z.number(),
  what: z.string(),
  /** The member's own note, if any. */
  note: z.string().nullable(),
  status,
  loggedAt: timestamp,
  /** Who approved or declined it, and when; null while it waits. */
  decidedBy: person.nullable(),
  decidedAt: timestamp.nullable(),
  /** The keeper's reason for declining, if they gave one. */
  declineReason: z.string().nullable(),
  /** Logged by an owner or admin for themselves, and so approved on entry. */
  loggedByKeeper: z.boolean(),
});

const entryParams = workspaceParams.extend({ entryId: z.string() });

export const serviceHoursContracts = {
  'serviceHours.record': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/service-hours',
    summary:
      'Across a range of days (UTC, both ends included): your own service hours entries and totals. Owners and admins also get everyone’s approved hours, every entry still waiting, and the entries decided in the range.',
    params: workspaceParams,
    query: dayRange,
    response: z.object({
      /** Whether the reader approves hours and reads everyone's: an owner or admin. */
      mayKeep: z.boolean(),
      /** The reader's own entries in the range, newest day first, and their sums. */
      mine: z.object({
        approvedHours: z.number(),
        pendingHours: z.number(),
        entries: z.array(entry),
      }),
      /**
       * For owners and admins: everyone on the roster today (members and
       * up, people only), most approved hours first, with their approved
       * hours in the range. Empty for everyone else.
       */
      people: z.array(
        z.object({
          id: uuid,
          name: z.string(),
          username: z.string(),
          approvedHours: z.number(),
        }),
      ),
      /** For owners and admins: every entry still waiting, whatever its day, oldest first. */
      pending: z.array(entry),
      /** For owners and admins: the entries approved or declined in the range, newest day first. */
      decided: z.array(entry),
      /**
       * The workspace's service hours goal, in whole hours, or null when
       * none is set: everyone who reads the record reads it.
       */
      goal,
    }),
  }),
  'serviceHours.goal': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/service-hours-goal',
    summary: `Set the approved service hours each member is asked to reach, in whole hours from ${SERVICE_GOAL_MIN} to ${SERVICE_GOAL_MAX}, or clear it with null. Owners and admins, never an agent.`,
    params: workspaceParams,
    body: z.object({ hours: goal }),
    response: z.object({ hours: goal }),
  }),
  'serviceHours.log': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/service-hours',
    summary:
      'Log your own service hours: the day (not one still to come), how long in quarter hours from 0.25 to 24, what you did, and a note if wanted. It waits for an owner or admin; one an owner or admin logs for themselves counts at once.',
    params: workspaceParams,
    body: z.object({
      servedOn: dueDateSchema,
      hours,
      what,
      note: optionalText(SERVICE_NOTE_MAX).optional(),
    }),
    status: 201,
    response: z.object({ entry }),
  }),
  'serviceHours.approve': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/service-hours/:entryId/approve',
    summary: 'Approve someone else’s waiting entry, so its hours count. Owners and admins.',
    params: entryParams,
    response: z.object({ entry }),
  }),
  'serviceHours.decline': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/service-hours/:entryId/decline',
    summary:
      'Decline someone else’s waiting entry, with a short reason if wanted; it does not count. Owners and admins.',
    params: entryParams,
    body: z.object({ reason: optionalText(SERVICE_REASON_MAX).optional() }),
    response: z.object({ entry }),
  }),
  'serviceHours.undo': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/service-hours/:entryId/undo',
    summary:
      'Take back the decision on someone else’s entry, so it waits again. Owners and admins.',
    params: entryParams,
    response: z.object({ entry }),
  }),
  'serviceHours.withdraw': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/service-hours/:entryId',
    summary:
      'Withdraw your own entry while it waits; an owner or admin may also withdraw one they logged for themselves.',
    params: entryParams,
    status: 204,
    response: null,
  }),
};
