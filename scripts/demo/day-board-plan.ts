/**
 * The board's working day in demo:day (day-board.ts), without a stack:
 * who holds which seat, and when its meetings fall. Pure, so it is tested
 * without one.
 */

import { localMidnight } from './day-dates.ts';

/** The people of the board: the owner, watching, and the three seeded teammates. */
export type Cast = 'owner' | 'alex' | 'john' | 'mia';

/** The teammates by their demo address; the owner signs in apart. */
export const TEAMMATE_EMAILS: Readonly<Record<Exclude<Cast, 'owner'>, string>> = {
  alex: 'alex@robis.test',
  john: 'john@robis.test',
  mia: 'mia@robis.test',
};

/** The board's workspace, made for it when the owner has none. */
export const BOARD_WORKSPACE = { name: 'Robis board', slug: 'robis-board' } as const;

/** Whether a workspace is the board's, which the everyday burst leaves alone. */
export const isBoardWorkspace = (workspace: { slug: string; name: string }) =>
  workspace.slug === BOARD_WORKSPACE.slug || workspace.name === BOARD_WORKSPACE.name;

/** A voting seat added to the template's, left vacant: the board is recruiting for it. */
export const VACANT_SEAT = {
  name: 'Independent director',
  description: 'An independent non-executive director. The board is recruiting for it.',
  voting: true,
} as const;

/**
 * Who holds each seat of the board of directors template, and the one
 * added. The owner chairs and is a director; Alex runs the product and
 * John the money, each a director too; Mia is the company secretary, who
 * keeps the records and has no vote.
 */
export const SEAT_PLAN: readonly { seat: string; holder: Cast | null }[] = [
  { seat: 'President', holder: 'owner' },
  { seat: 'Vice president', holder: 'alex' },
  { seat: 'Treasurer', holder: 'john' },
  { seat: 'Secretary', holder: 'mia' },
  { seat: 'Director 1', holder: 'owner' },
  { seat: 'Director 2', holder: 'alex' },
  { seat: 'Director 3', holder: 'john' },
  { seat: VACANT_SEAT.name, holder: null },
];

/** A seat as the seats list gives it, as far as the plan needs. */
export type SeatRow = {
  id: string;
  name: string;
  voting: boolean;
  holder: { userId: string | null } | null;
  archivedAt: string | null;
};

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The seat of this name in use, if the workspace has it. */
export const seatNamed = (seats: readonly SeatRow[], name: string) =>
  seats.find((seat) => seat.archivedAt === null && sameName(seat.name, name)) ?? null;

/**
 * The terms to start: each planned holder's seat that is in use and held
 * by nobody today. A seat already held, archived or missing is passed
 * over, so running again starts none.
 */
export function termsToStart(
  seats: readonly SeatRow[],
  ids: Readonly<Record<Cast, string>>,
): { seatId: string; seatName: string; userId: string }[] {
  return SEAT_PLAN.flatMap(({ seat, holder }) => {
    const found = seatNamed(seats, seat);
    if (!holder || !found || found.holder) return [];
    return [{ seatId: found.id, seatName: found.name, userId: ids[holder] }];
  });
}

/** Terms began this long ago, so the last meeting falls inside them. */
export const TERMS_BEGAN_DAYS_AGO = 120;
/** The last board meeting was about four weeks ago. */
const LAST_MEETING_DAYS_AGO = 28;
/** The written resolution that passed went round twelve days ago, after that meeting. */
const RESOLUTION_DAYS_AGO = 12;
/** The committee meets in six days. */
const COMMITTEE_IN_DAYS = 6;
/** Board meetings start at ten; the resolution went out at eleven, the committee meets at two. */
const MORNING_HOUR = 10;
const RESOLUTION_HOUR = 11;
const COMMITTEE_HOUR = 14;
/** Today's meeting starts this many hours after the next whole hour... */
const LEAD_HOURS = 2;
/** ...when that is no later than five; otherwise it is tomorrow morning. */
const LATEST_START_HOUR = 17;

const SATURDAY = 6;
const SUNDAY = 0;

const at = (day: Date, hour: number) =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour);

/** The last board meeting: four weeks ago at ten, moved back to the Friday when that is a weekend. */
export function lastMeetingStart(now: Date): Date {
  const day = localMidnight(now, -LAST_MEETING_DAYS_AGO);
  const back = day.getDay() === SATURDAY ? 1 : day.getDay() === SUNDAY ? 2 : 0;
  return at(localMidnight(day, -back), MORNING_HOUR);
}

/**
 * Today's board meeting: two hours after the next whole hour, when that
 * is still today and no later than five; otherwise tomorrow at ten.
 */
export function nextMeetingStart(now: Date): Date {
  const start = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    now.getHours() + 1 + LEAD_HOURS,
  );
  const today = start.getDate() === now.getDate();
  if (today && start.getHours() <= LATEST_START_HOUR) return start;
  return at(localMidnight(now, 1), MORNING_HOUR);
}

/** When the written resolution that passed went round: after the last meeting, before today. */
export const passedResolutionAt = (now: Date) =>
  at(localMidnight(now, -RESOLUTION_DAYS_AGO), RESOLUTION_HOUR);

/** The Audit and risk committee's next meeting. */
export const committeeMeetingStart = (now: Date) =>
  at(localMidnight(now, COMMITTEE_IN_DAYS), COMMITTEE_HOUR);
