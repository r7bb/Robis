/**
 * Development only: the board's past, for demo:day (day-board.ts). The API
 * makes everything now; these steps move what belongs to earlier days
 * back to them in the local stack's database, as day-history.ts does for
 * the everyday burst, through the same container and role.
 *
 * Only rows the board's day made are touched, each by id: the last
 * meeting and what came of it (answers, attendance, motions, decisions,
 * notes, minutes, actions), the written resolution that passed, and when
 * notice of the next meeting was given, so it does not read as called at
 * short notice. The next meeting itself stays where it is, on today or
 * tomorrow, and the audit trail is never touched.
 */

import { ids, runSql } from './day-history.ts';

const stamp = (at: Date) => `'${at.toISOString()}'::timestamptz`;
/** One id for SQL, checked to be one first. */
const one = (id: string) => {
  ids([id]);
  return `'${id}'::uuid`;
};

/** Days before the meeting that notice of it was given, and that people answered. */
const NOTICE_DAYS = 14;
const ANSWERED_DAYS = 3;

/**
 * Before anything is recorded at the last meeting: it was called two weeks
 * ahead and people answered a few days before, so the minutes drafted
 * from it read as a meeting called with notice, nobody absent unasked.
 */
export async function backdateLastCall(meetingId: string, startsAt: Date): Promise<void> {
  const m = one(meetingId);
  const at = stamp(startsAt);
  await runSql(`BEGIN;
UPDATE meetings SET created_at = ${at} - interval '${NOTICE_DAYS} days',
  notice_given_at = ${at} - interval '${NOTICE_DAYS} days',
  updated_at = ${at} - interval '${NOTICE_DAYS} days'
  WHERE id = ${m};
UPDATE meeting_attendees SET responded_at = ${at} - interval '${ANSWERED_DAYS} days'
  WHERE meeting_id = ${m} AND responded_at IS NOT NULL;
COMMIT;
`);
}

/** Each motion took this long, in order, from the meeting's start. */
const MOTION_SLOT = "interval '20 minutes'";

/**
 * After the last meeting's business: its motions on the meeting's morning
 * in the order moved, the decisions they became when they closed, the
 * attendance as the meeting began, its notes that afternoon, the minutes
 * drafted the next day and submitted the day after, and its actions filed
 * that afternoon, the finished ones done a few days on.
 */
export async function backdateLastMeeting(
  meetingId: string,
  startsAt: Date,
  actionIds: readonly string[],
): Promise<void> {
  const m = one(meetingId);
  const at = stamp(startsAt);
  const actions =
    actionIds.length === 0
      ? ''
      : `UPDATE issues SET created_at = ${at} + interval '4 hours',
  updated_at = CASE WHEN status = 'DONE' THEN ${at} + interval '6 days' ELSE ${at} + interval '4 hours' END,
  completed_at = CASE WHEN status = 'DONE' THEN ${at} + interval '6 days' ELSE NULL END
  WHERE id = ANY(${ids(actionIds)});\n`;
  await runSql(`BEGIN;
UPDATE motions t SET created_at = ${at} + v.n * ${MOTION_SLOT},
  opened_at = CASE WHEN t.opened_at IS NULL THEN NULL ELSE ${at} + v.n * ${MOTION_SLOT} + interval '5 minutes' END,
  closed_at = CASE WHEN t.closed_at IS NULL THEN NULL ELSE ${at} + v.n * ${MOTION_SLOT} + interval '15 minutes' END
  FROM (SELECT id, row_number() OVER (ORDER BY created_at, id) AS n FROM motions WHERE meeting_id = ${m}) v
  WHERE t.id = v.id;
UPDATE decisions d SET created_at = t.closed_at, updated_at = t.closed_at,
  decided_at = CASE WHEN d.decided_at IS NULL THEN NULL ELSE t.closed_at END
  FROM motions t WHERE t.meeting_id = ${m} AND d.id = t.decision_id AND t.closed_at IS NOT NULL;
UPDATE meeting_presence SET marked_at = ${at} WHERE meeting_id = ${m};
UPDATE meetings SET notes_updated_at = ${at} + interval '3 hours' WHERE id = ${m} AND notes_updated_at IS NOT NULL;
UPDATE documents SET created_at = ${at} + interval '1 day', updated_at = ${at} + interval '2 days'
  WHERE id IN (SELECT document_id FROM minutes WHERE meeting_id = ${m});
UPDATE minutes SET created_at = ${at} + interval '1 day', updated_at = ${at} + interval '2 days',
  submitted_at = CASE WHEN submitted_at IS NULL THEN NULL ELSE ${at} + interval '2 days' END
  WHERE meeting_id = ${m};
${actions}COMMIT;
`);
}

/**
 * The written resolution that passed: proposed at `proposedAt`, answered
 * over the next day or so, settled two days on, the decision it became
 * decided then.
 */
export async function backdateResolution(resolutionId: string, proposedAt: Date): Promise<void> {
  const r = one(resolutionId);
  const at = stamp(proposedAt);
  await runSql(`BEGIN;
UPDATE resolutions SET created_at = ${at}, closes_at = ${at} + interval '7 days',
  closed_at = CASE WHEN closed_at IS NULL THEN NULL ELSE ${at} + interval '2 days' END
  WHERE id = ${r};
UPDATE resolution_seats t SET answered_at = ${at} + v.n * interval '9 hours'
  FROM (SELECT seat_id, row_number() OVER (ORDER BY answered_at, seat_id) AS n
        FROM resolution_seats WHERE resolution_id = ${r} AND answered_at IS NOT NULL) v
  WHERE t.resolution_id = ${r} AND t.seat_id = v.seat_id;
UPDATE decisions SET created_at = ${at} + interval '2 days', updated_at = ${at} + interval '2 days',
  decided_at = ${at} + interval '2 days'
  WHERE id = (SELECT decision_id FROM resolutions WHERE id = ${r});
COMMIT;
`);
}

/** Notice of the next meeting went out this many days ago: more than the days the board asks. */
const NEXT_NOTICE_DAYS = 10;

/**
 * Notice of the next meeting was given ten days ago, as a board gives it.
 * Only when notice was given and the meeting made: its start, its answers
 * and everything else about it stay on today.
 */
export async function backdateNextNotice(meetingId: string): Promise<void> {
  await runSql(`UPDATE meetings SET notice_given_at = now() - interval '${NEXT_NOTICE_DAYS} days',
  created_at = now() - interval '${NEXT_NOTICE_DAYS} days'
  WHERE id = ${one(meetingId)};
`);
}
