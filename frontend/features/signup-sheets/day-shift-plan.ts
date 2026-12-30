import { minutesOfTime } from '@robis/shared';
import { signupSheetHref } from '../calendar/week-signups.ts';
import type { PlanMeeting } from '../home/day-plan.ts';

/** What the plan needs of a shift you hold a place on (from `signupSheets.mine`). */
type DayShift = {
  signupId: string;
  workspaceId: string;
  workspaceName: string;
  sheetId: string;
  sheetTitle: string;
  label: string;
  startsAt: string | null;
  endsAt: string | null;
  daysAway: number;
};

/**
 * Today's shifts with times, as entries the day plan keeps clear like
 * meetings, so no focus block lands in the middle of one. Their times are
 * read on the browser's clock, as written on the sheet. Tomorrow's, and a
 * shift without times, are left out.
 */
export function shiftsForPlan(shifts: readonly DayShift[], now: Date): PlanMeeting[] {
  return shifts.flatMap((shift) => {
    if (shift.daysAway !== 0 || !shift.startsAt || !shift.endsAt) return [];
    const starts = minutesOfTime(shift.startsAt);
    const ends = minutesOfTime(shift.endsAt);
    if (starts === null || ends === null || ends <= starts) return [];
    const startsAt = new Date(now);
    startsAt.setHours(Math.floor(starts / 60), starts % 60, 0, 0);
    return [
      {
        id: `shift-${shift.signupId}`,
        title: `${shift.label}, ${shift.sheetTitle}`,
        startsAt,
        minutes: ends - starts,
        shift: {
          href: signupSheetHref(shift.workspaceId, shift.sheetId),
          workspaceName: shift.workspaceName,
        },
      },
    ];
  });
}
