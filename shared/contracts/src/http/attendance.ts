import { z } from 'zod';
import {
  ATTENDANCE_DAYS_MAX,
  ATTENDANCE_EXPECTATION_MAX,
  ATTENDANCE_EXPECTATION_MIN,
} from '../attendance.ts';
import { dueDateSchema, uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * The attendance record (organization mode): across a range of days, how
 * many meetings with attendance taken each member was marked present at.
 * Read only, from the presence the chair already marks on a meeting's
 * motions. Every route needs `reimbursement:file` (members and up, never a
 * guest or an agent). The owners and admins read everyone's count; every
 * other member reads only their own. The owners and admins may set the
 * workspace's attendance expectation, which everyone who reads the record
 * reads too.
 */

const DAY_MS = 86_400_000;

/**
 * The range, as calendar days in UTC, both ends included: `from` no later
 * than `to`, and at most `ATTENDANCE_DAYS_MAX` days apart. The service
 * hours record reads over the same ranges.
 */
export const dayRange = z
  .object({ from: dueDateSchema, to: dueDateSchema })
  .refine(({ from, to }) => from <= to, { message: 'Start on or before the end', path: ['to'] })
  .refine(({ from, to }) => (Date.parse(to) - Date.parse(from)) / DAY_MS <= ATTENDANCE_DAYS_MAX, {
    message: `Keep the range to ${ATTENDANCE_DAYS_MAX} days`,
    path: ['to'],
  });

/**
 * The attendance expectation: the share of meetings with attendance taken
 * a member is asked to be at, a whole percentage from
 * `ATTENDANCE_EXPECTATION_MIN` to `_MAX`; null when none is set.
 */
const expectation = z
  .number()
  .int('Use a whole number')
  .min(ATTENDANCE_EXPECTATION_MIN, `Use ${ATTENDANCE_EXPECTATION_MIN} or more`)
  .max(ATTENDANCE_EXPECTATION_MAX, `Use ${ATTENDANCE_EXPECTATION_MAX} or less`)
  .nullable();

export const attendanceContracts = {
  'attendance.record': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/attendance',
    summary: `Across a range of days (UTC, both ends included, at most ${ATTENDANCE_DAYS_MAX} apart): the meetings where attendance was taken, and how many of them you were marked present at. Owners and admins also get every member’s count.`,
    params: workspaceParams,
    query: dayRange,
    response: z.object({
      /**
       * The meetings that start in the range (by `startsAt`, as a UTC day)
       * with at least one person marked present, earliest first. A
       * repeating meeting counts once: presence is kept per meeting, not
       * per occurrence.
       */
      meetings: z.array(z.object({ id: uuid, title: z.string(), startsAt: timestamp })),
      /**
       * For owners and admins: everyone on the roster today (members and
       * up, people only), by name, with how many of those meetings each was
       * present at. Empty for everyone else.
       */
      people: z.array(
        z.object({
          id: uuid,
          name: z.string(),
          username: z.string(),
          present: z.number().int(),
        }),
      ),
      /**
       * The reader's own count, and which of the meetings they were marked
       * present at (ids, earliest first); null only for someone not on the
       * roster.
       */
      mine: z.object({ present: z.number().int(), meetingIds: z.array(uuid) }).nullable(),
      /** Whether the reader reads everyone's count: an owner or admin. */
      mayKeep: z.boolean(),
      /**
       * The workspace's attendance expectation, a whole percentage, or
       * null when none is set: everyone who reads the record reads it.
       */
      expectation,
    }),
  }),
  'attendance.expectation': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/attendance-expectation',
    summary: `Set the share of meetings with attendance taken a member is asked to be at, a whole percentage from ${ATTENDANCE_EXPECTATION_MIN} to ${ATTENDANCE_EXPECTATION_MAX}, or clear it with null. Owners and admins, never an agent.`,
    params: workspaceParams,
    body: z.object({ expectation }),
    response: z.object({ expectation }),
  }),
};
