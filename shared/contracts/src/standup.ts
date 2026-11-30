/**
 * A standup, from what really happened: what was finished since the last
 * working day began, what is under way, and what is held up and by what.
 * Written as plain text to paste anywhere; nothing is sent to any model.
 */

export type StandupIssue = { key: string; title: string };
export type StandupParts = {
  done: readonly StandupIssue[];
  doing: readonly StandupIssue[];
  blocked: readonly (StandupIssue & { waitingOn: readonly string[] })[];
};

const DAY_MS = 24 * 60 * 60 * 1000;
const SUNDAY = 0;
const MONDAY = 1;

/**
 * When "since yesterday" starts, on the person's own clock: the start of
 * the last working day before today, so a Monday's standup covers Friday.
 */
export function standupSince(now: Date): Date {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const back = now.getDay() === MONDAY ? 3 : now.getDay() === SUNDAY ? 2 : 1;
  return new Date(start.getTime() - back * DAY_MS);
}

const line = (issue: StandupIssue) => `- ${issue.key} ${issue.title}`;

/** The standup as text: three short sections, each saying so when it is empty. */
export function standupText(parts: StandupParts, yesterday = 'Yesterday'): string {
  const done = parts.done.length ? parts.done.map(line) : ['- Nothing finished'];
  const doing = parts.doing.length ? parts.doing.map(line) : ['- Nothing under way'];
  const blocked = parts.blocked.length
    ? parts.blocked.map((issue) => `${line(issue)} (waiting on ${issue.waitingOn.join(', ')})`)
    : ['- Nothing'];
  return [`${yesterday}:`, ...done, '', 'Today:', ...doing, '', 'Blocked:', ...blocked].join('\n');
}
