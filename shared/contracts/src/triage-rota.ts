/**
 * A board's triage rota: the people who take turns watching its triage, a
 * week each, Monday to Sunday by UTC. Whoever's week it is hears of each new
 * arrival. The rota is the order given; a turn for someone no longer able to
 * watch (left, or not a person) passes to the next who can, so a week is
 * never nobody's while anyone on it remains.
 */

/** People on one rota at most: a team, not a company. */
export const TRIAGE_ROTA_MAX = 20;

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_DAYS = 7;

/** The Monday of the week a day falls in, as `2026-11-30`. */
export function weekStartOf(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  const sinceMonday = (date.getUTCDay() + 6) % WEEK_DAYS;
  return new Date(date.getTime() - sinceMonday * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Whose week it is on `today`: counted in whole weeks from the week the rota
 * began, round the rota, skipping anyone `canWatch` refuses. Null for an empty
 * rota, or one nobody on it can watch.
 */
export function onTriageDuty(
  rota: readonly string[],
  startedOn: string | null,
  today: string,
  canWatch: (userId: string) => boolean = () => true,
): string | null {
  if (rota.length === 0) return null;
  const from = Date.parse(`${weekStartOf(startedOn ?? today)}T00:00:00Z`);
  const now = Date.parse(`${weekStartOf(today)}T00:00:00Z`);
  const weeks = Math.max(0, Math.round((now - from) / (WEEK_DAYS * DAY_MS)));
  for (let step = 0; step < rota.length; step++) {
    const userId = rota[(weeks + step) % rota.length]!;
    if (canWatch(userId)) return userId;
  }
  return null;
}
