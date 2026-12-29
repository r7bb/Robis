import { z } from 'zod';
import { withoutHiddenMarks } from '../hidden-marks.ts';
import {
  isOrgDateRule,
  ORG_DATE_LEAD_DAYS_MAX,
  ORG_DATE_NAME_MAX,
  ORG_DATE_NOTES_MAX,
  ORG_DATE_WEEKDAY_NTHS,
  ORG_DATE_WORKDAY_NTHS,
} from '../org-dates.ts';
import { dueDateSchema, uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * The organization calendar (organization mode, O7): yearly dates, each
 * for a seat or for the whole workspace. Everyone who reads the calendar
 * reads them (`meeting:read`); admins and owners add, change and archive
 * them (`org_date:manage`), never an agent. Ids in paths stay plain
 * strings: one that is not here is a 404.
 */

const month = z.number().int().min(1).max(12);
const nthOf = (allowed: readonly number[]) =>
  z
    .number()
    .int()
    .refine((n) => allowed.includes(n), 'Pick which one');

/** A yearly rule: a fixed date, the nth or last of a weekday, or the first or last working day. */
const orgDateRuleShape = z
  .discriminatedUnion('kind', [
    z.object({ kind: z.literal('fixed'), month, day: z.number().int().min(1).max(31) }),
    z.object({
      kind: z.literal('weekday'),
      month,
      /** 0 Sunday to 6 Saturday. */
      weekday: z.number().int().min(0).max(6),
      /** First to fourth, or -1 for the last. */
      nth: nthOf(ORG_DATE_WEEKDAY_NTHS),
    }),
    z.object({
      kind: z.literal('workday'),
      month,
      /** The first (1) or last (-1) working day. */
      nth: nthOf(ORG_DATE_WORKDAY_NTHS),
    }),
  ])
  .refine(isOrgDateRule, 'That month has no such day');

/** A name, trimmed and without hidden marks; one that is nothing but those is blank. */
const dateName = z
  .string()
  .trim()
  .min(1, 'Name the date')
  .max(ORG_DATE_NAME_MAX, `Keep it to ${ORG_DATE_NAME_MAX} characters`)
  .transform((text) => withoutHiddenMarks(text).trim())
  .pipe(z.string().min(1, 'Name the date'));

/** Notes as written, without hidden marks: trimmed, and blank means none. */
const notes = z
  .string()
  .trim()
  .max(ORG_DATE_NOTES_MAX, `Keep it to ${ORG_DATE_NOTES_MAX} characters`)
  .transform((text) => withoutHiddenMarks(text).trim() || null)
  .nullable();

const leadDays = z.number().int().min(0).max(ORG_DATE_LEAD_DAYS_MAX);

/** Who holds a seat on a day; `name` is null once their account has gone. */
const holderShape = z.object({ userId: uuid.nullable(), name: z.string().nullable() });

const orgDate = z.object({
  id: uuid,
  name: z.string(),
  rule: orgDateRuleShape,
  /** Days before the date that a heads up shows; 0 for the day alone. */
  leadDays: z.number().int(),
  notes: z.string().nullable(),
  /** The seat it belongs to, or null for the whole workspace. */
  seat: z.object({ id: uuid, name: z.string(), archived: z.boolean() }).nullable(),
  /**
   * The next time it comes, on or after today, and for a seat's date who
   * holds the seat that day (null when nobody does yet). Null while archived.
   */
  next: z.object({ on: z.string(), holder: holderShape.nullable() }).nullable(),
  archivedAt: timestamp.nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
});

const dateParams = workspaceParams.extend({ dateId: z.string() });

export const orgDateContracts = {
  'orgDates.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/org-dates',
    summary:
      'The organization calendar’s yearly dates, those in use soonest first, then the archived; each with its next day and who holds its seat then.',
    params: workspaceParams,
    response: z.object({
      dates: z.array(orgDate),
      /** Whether the reader may add, change and archive dates. */
      mayManage: z.boolean(),
    }),
  }),
  'orgDates.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/org-dates',
    summary:
      'Add a yearly date: its name, its rule, and if wanted a heads up so many days before, a seat it belongs to (the whole workspace unless told) and notes.',
    params: workspaceParams,
    body: z.object({
      name: dateName,
      rule: orgDateRuleShape,
      leadDays: leadDays.optional(),
      seatId: uuid.nullable().optional(),
      notes: notes.optional(),
    }),
    status: 201,
    response: z.object({ date: orgDate }),
  }),
  'orgDates.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/org-dates/:dateId',
    summary:
      'Change a yearly date’s name, rule, heads up, seat or notes; an archived date stays as it was.',
    params: dateParams,
    body: z
      .object({
        name: dateName,
        rule: orgDateRuleShape,
        leadDays,
        seatId: uuid.nullable(),
        notes,
      })
      .partial()
      .refine((v) => Object.keys(v).length > 0, 'No fields to update'),
    response: z.object({ date: orgDate }),
  }),
  'orgDates.archive': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/org-dates/:dateId/archive',
    summary: 'Archive a yearly date: it is kept, and lands on nobody’s day from now on.',
    params: dateParams,
    response: z.object({ date: orgDate }),
  }),
  'orgDates.mine': contract({
    method: 'GET',
    path: '/me/org-dates',
    summary:
      'The yearly dates on your day, in every workspace you are in: those of the seats you hold on each date, and those for everyone, from their heads up to the day itself.',
    // The day comes from the browser, which knows where its day begins.
    query: z.object({ on: dueDateSchema }),
    response: z.object({
      dates: z.array(
        z.object({
          id: uuid,
          name: z.string(),
          notes: z.string().nullable(),
          /** The day it falls. */
          on: z.string(),
          /** Days from the day asked about to the date: 0 on the day. */
          daysAway: z.number().int(),
          workspaceId: uuid,
          workspaceName: z.string(),
          /** The seat that brings it to you, or null for a date for everyone. */
          seatName: z.string().nullable(),
          /** That seat's id, for a link to its page; null for a date for everyone. */
          seatId: uuid.nullable(),
        }),
      ),
    }),
  }),
};
