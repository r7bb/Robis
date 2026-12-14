/** The meeting worth a line in the top bar: one under way, or one starting within the hour. */

const MINUTE = 60_000;
/** Further off than this, a meeting is not news yet. */
const SOON_MINUTES = 60;

type Meeting = {
  id: string;
  title: string;
  startsAt: string;
  durationMinutes: number;
};

export type NextMeeting<M extends Meeting> =
  | { meeting: M; state: 'now'; minutesLeft: number }
  | { meeting: M; state: 'soon'; minutesAway: number };

/**
 * The meeting under way (the one that began last, if two overlap), else the
 * next to start within the hour; null when there is neither.
 */
export function nextMeeting<M extends Meeting>(
  meetings: readonly M[],
  now: Date,
): NextMeeting<M> | null {
  const at = now.getTime();
  const span = (m: M) => {
    const start = new Date(m.startsAt).getTime();
    return { m, start, end: start + m.durationMinutes * MINUTE };
  };
  const all = meetings.map(span);
  const under = all
    .filter(({ start, end }) => start <= at && at < end)
    .sort((a, b) => b.start - a.start)[0];
  if (under) {
    return { meeting: under.m, state: 'now', minutesLeft: Math.ceil((under.end - at) / MINUTE) };
  }
  const soon = all
    .filter(({ start }) => start > at && start - at <= SOON_MINUTES * MINUTE)
    .sort((a, b) => a.start - b.start)[0];
  if (!soon) return null;
  return { meeting: soon.m, state: 'soon', minutesAway: Math.ceil((soon.start - at) / MINUTE) };
}
