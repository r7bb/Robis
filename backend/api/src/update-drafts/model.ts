import {
  durationText,
  hillPhase,
  PROJECT_UPDATE_MAX_LENGTH,
  type ProjectUpdateHealth,
  type UpdateDraftCounts,
} from '@robis/shared';

/**
 * A board's week as a status draft, worked out from its issues alone: what
 * shipped, what was started, what slipped past its due day and what is
 * blocked, a few of each named, and a suggested health with the reason in a
 * sentence. Pure, so the same week always reads the same; nothing is sent
 * to any model.
 */

export type DraftIssue = { key: string; title: string; dueOn: string | null };
export type DraftGroup = { count: number; issues: readonly DraftIssue[] };
export type BoardWeekActivity = {
  shipped: DraftGroup;
  started: DraftGroup;
  slipped: DraftGroup;
  blocked: DraftGroup;
  filed: number;
  loggedMinutes: number;
  /** The board's running cycle and its burn-up so far, if one is running. */
  cycle?: { name: string; done: number; planned: number; endsOn: string } | null;
  /** Releases due in the coming week with work still open on this board. */
  releasesDue?: readonly { name: string; targetOn: string; open: number }[];
  /** Where the board's hill chart dots stand now, those placed, in the board's order. */
  hill?: readonly { name: string; position: number }[];
};
export type UpdateDraft = {
  health: ProjectUpdateHealth;
  reason: string;
  body: string;
  counts: UpdateDraftCounts;
};

/** This many slipped in a week is off track, however much shipped. */
const OFF_TRACK_SLIPPED = 3;
/** With nothing shipped, this many slipped or blocked is off track. */
const OFF_TRACK_STALLED = 2;
/** A title past this is cut, so a long one does not crowd the rest out. */
const TITLE_MAX = 60;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONDAY = 1;
/** The weekly look runs at this hour, UTC, on Mondays: the morning in Europe, before work in the Americas. */
const LOOK_HOUR_UTC = 6;
const DAY_MS = 86_400_000;
const WEEK_DAYS = 7;

const issuesWord = (count: number) => (count === 1 ? '1 issue' : `${count} issues`);

/** "14 Dec", from `YYYY-MM-DD`, the same wherever it is read. */
export function dayText(day: string): string {
  const [, month, date] = day.split('-').map(Number);
  return `${date} ${MONTHS[(month ?? 1) - 1]}`;
}

export const countsOf = (week: BoardWeekActivity): UpdateDraftCounts => ({
  shipped: week.shipped.count,
  slipped: week.slipped.count,
  blocked: week.blocked.count,
  started: week.started.count,
});

/** Whether the week has anything to say: a board where nothing moved gets no weekly draft. */
export function hasActivity(week: BoardWeekActivity): boolean {
  const { shipped, slipped, blocked, started } = countsOf(week);
  return shipped + slipped + blocked + started + week.filed + week.loggedMinutes > 0;
}

/** "2 issues slipped past their due day and 1 is blocked", or empty when neither. */
function troubleText(slipped: number, blocked: number): string {
  const parts: string[] = [];
  if (slipped) {
    parts.push(`${issuesWord(slipped)} slipped past ${slipped === 1 ? 'its' : 'their'} due day`);
  }
  if (blocked) {
    const noun = slipped ? String(blocked) : issuesWord(blocked);
    parts.push(`${noun} ${blocked === 1 ? 'is' : 'are'} blocked`);
  }
  return parts.join(' and ');
}

function healthOf({ shipped, slipped, blocked }: UpdateDraftCounts): ProjectUpdateHealth {
  if (slipped >= OFF_TRACK_SLIPPED) return 'off_track';
  if (shipped === 0 && slipped + blocked >= OFF_TRACK_STALLED) return 'off_track';
  return slipped + blocked > 0 ? 'at_risk' : 'on_track';
}

/**
 * A health to suggest, and why: off track when three or more slipped, or
 * nothing shipped while two or more slipped or are blocked; at risk when any
 * slipped or is blocked; on track otherwise. Only a suggestion: whoever
 * approves the draft has the last word.
 */
export function suggestHealth(counts: UpdateDraftCounts): {
  health: ProjectUpdateHealth;
  reason: string;
} {
  const health = healthOf(counts);
  const trouble = troubleText(counts.slipped, counts.blocked);
  if (!trouble) {
    const reason = counts.shipped
      ? `${issuesWord(counts.shipped)} shipped, and nothing slipped or is blocked.`
      : 'Nothing slipped past its due day or is blocked.';
    return { health, reason };
  }
  if (counts.shipped === 0) return { health, reason: `Nothing shipped, and ${trouble}.` };
  return { health, reason: `${trouble}, against ${counts.shipped} shipped.` };
}

const titled = (title: string) =>
  title.length > TITLE_MAX ? `${title.slice(0, TITLE_MAX - 1).trimEnd()}…` : title;

/** "Slipped (3): WEB-9 Invoice export, due 10 Dec · WEB-12 Login · 1 more", or nothing. */
function groupLine(heading: string, group: DraftGroup, withDue = false): string[] {
  if (group.count === 0) return [];
  const named = group.issues.map((issue) => {
    const due = withDue && issue.dueOn ? `, due ${dayText(issue.dueOn)}` : '';
    return `${issue.key} ${titled(issue.title)}${due}`;
  });
  const more = group.count - group.issues.length;
  if (more > 0) named.push(`${more} more`);
  return [`${heading} (${group.count}): ${named.join(' · ')}`];
}

/** "Also 6 filed and 12h logged.", or nothing. */
function alsoLine(week: BoardWeekActivity): string[] {
  const parts = [
    ...(week.filed ? [`${week.filed} filed`] : []),
    ...(week.loggedMinutes ? [`${durationText(week.loggedMinutes)} logged`] : []),
  ];
  return parts.length ? [`Also ${parts.join(' and ')}.`] : [];
}

/** "Cycle: Sprint 4, 6 of 10 done, ends 18 Dec.", or nothing. */
function cycleLine(week: BoardWeekActivity): string[] {
  const { cycle } = week;
  if (!cycle) return [];
  return [
    `Cycle: ${titled(cycle.name)}, ${cycle.done} of ${cycle.planned} done, ends ${dayText(cycle.endsOn)}.`,
  ];
}

/** "Due: Release 2.1 on 19 Dec with 3 open here.", or nothing. */
function releasesLine(week: BoardWeekActivity): string[] {
  const due = week.releasesDue ?? [];
  if (due.length === 0) return [];
  const named = due.map(
    (release) =>
      `${titled(release.name)} on ${dayText(release.targetOn)} with ${release.open} open here`,
  );
  return [`Due: ${named.join(' · ')}.`];
}

/** "Hill: Beta, making it happen (60) · Launch, figuring it out (20).", or nothing. */
function hillLine(week: BoardWeekActivity): string[] {
  const dots = week.hill ?? [];
  if (dots.length === 0) return [];
  const named = dots.map(
    (dot) =>
      `${titled(dot.name)}, ${hillPhase(dot.position) === 'uphill' ? 'figuring it out' : 'making it happen'} (${dot.position})`,
  );
  return [`Hill: ${named.join(' · ')}.`];
}

/** The draft's text: the week, a line per kind of change, and what else happened. */
export function draftBody(week: BoardWeekActivity, weekEndsOn: string): string {
  const lines = [
    ...groupLine('Shipped', week.shipped),
    ...groupLine('Started', week.started),
    ...groupLine('Slipped', week.slipped, true),
    ...groupLine('Blocked', week.blocked),
  ];
  const opening = `The seven days to ${dayText(weekEndsOn)}.`;
  const middle = lines.length
    ? lines.join('\n')
    : 'A quiet week: nothing shipped, started, slipped or blocked.';
  const also = alsoLine(week);
  const ahead = [...cycleLine(week), ...releasesLine(week), ...hillLine(week)];
  const body = [opening, middle, ...(ahead.length ? [ahead.join('\n')] : []), ...also].join('\n\n');
  return body.length > PROJECT_UPDATE_MAX_LENGTH
    ? `${body.slice(0, PROJECT_UPDATE_MAX_LENGTH - 1)}…`
    : body;
}

/** A board's week as a draft: its text, its counts and a suggested health with the reason. */
export function draftOf(week: BoardWeekActivity, weekEndsOn: string): UpdateDraft {
  const counts = countsOf(week);
  return { ...suggestHealth(counts), body: draftBody(week, weekEndsOn), counts };
}

/** How long until the next weekly look: Monday at six, UTC, strictly after `now`. */
export function untilNextLook(now: Date): number {
  const daysAhead = (MONDAY - now.getUTCDay() + WEEK_DAYS) % WEEK_DAYS;
  const next = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + daysAhead,
    LOOK_HOUR_UTC,
  );
  return next > now.getTime() ? next - now.getTime() : next + WEEK_DAYS * DAY_MS - now.getTime();
}
