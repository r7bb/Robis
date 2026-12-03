/**
 * The public status page, worked out from the services' beats: whether each
 * is up now, and how much of each day it was, over the last 90 days. A
 * minute with no beat counts as down, so the computer sleeping shows as
 * the outage it is. Days before the record began have no figure rather
 * than a perfect one.
 */

export const STATUS_WINDOW_DAYS = 90;
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** A service is up while its latest beat is this recent: two missed beats and a margin. */
export const STATUS_FRESH_MS = 3 * MINUTE_MS;

export type StatusDay = { day: string; uptime: number | null };
export type ComponentStatus<C extends string = string> = {
  component: C;
  up: boolean;
  /** Share of the window's tracked minutes it was up; null before any record. */
  uptime: number | null;
  days: StatusDay[];
};

type Beats<C extends string> = {
  components: readonly C[];
  /** Minutes with a beat, per component per UTC day. */
  days: readonly { component: string; day: string; minutes: number }[];
  latest: readonly { component: string; at: Date }[];
  /** When the record begins. */
  since: Date | null;
  now: number;
};

const dayStart = (day: string) => Date.parse(`${day}T00:00:00Z`);
const dayOf = (time: number) => new Date(time).toISOString().slice(0, 10);

/** The minutes of `day` there should be a beat for: after the record began, up to the last full minute. */
export function expectedMinutes(day: string, since: Date | null, now: number): number {
  if (!since) return 0;
  const from = Math.max(dayStart(day), Math.floor(since.getTime() / MINUTE_MS) * MINUTE_MS);
  const lastFull = Math.floor(now / MINUTE_MS) * MINUTE_MS;
  const to = Math.min(dayStart(day) + DAY_MS, lastFull);
  return Math.max(0, Math.floor((to - from) / MINUTE_MS));
}

/** The last `count` UTC days, oldest first, ending today. */
export function windowDays(now: number, count = STATUS_WINDOW_DAYS): string[] {
  const today = dayStart(dayOf(now));
  return Array.from({ length: count }, (_, i) => dayOf(today - (count - 1 - i) * DAY_MS));
}

function componentStatus<C extends string>(
  component: C,
  beats: Beats<C>,
  days: readonly string[],
): ComponentStatus<C> {
  const counts = new Map(
    beats.days.filter((d) => d.component === component).map((d) => [d.day, d.minutes]),
  );
  let up = 0;
  let expected = 0;
  const shown = days.map((day) => {
    const want = expectedMinutes(day, beats.since, beats.now);
    const have = Math.min(counts.get(day) ?? 0, want);
    up += have;
    expected += want;
    return { day, uptime: want > 0 ? have / want : null };
  });
  const latest = beats.latest.find((b) => b.component === component)?.at.getTime();
  return {
    component,
    up: latest !== undefined && beats.now - latest <= STATUS_FRESH_MS,
    uptime: expected > 0 ? up / expected : null,
    days: shown,
  };
}

export function statusOf<C extends string>(beats: Beats<C>): ComponentStatus<C>[] {
  const days = windowDays(beats.now);
  return beats.components.map((component) => componentStatus(component, beats, days));
}
