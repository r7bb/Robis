import type { Mail } from './mailer.ts';
import { footer, oneLine, unsubscribeHeaders } from './messages.ts';

/**
 * The Monday summary, for someone who asked for it: per workspace, what
 * they finished, what is due, and a triage week if it is theirs. Plain
 * text, as every Robis email is; every line a key, a title and a link.
 */

export type WeeklyLine = { key: string; title: string; dueOn: string | null; link: string };
export type WeeklyList = { count: number; issues: readonly WeeklyLine[] };
export type WeeklySection = {
  name: string;
  /** Where the rest of a cut-short list can be seen: the Feed, with Your day on it. */
  link: string;
  finished: WeeklyList;
  due: WeeklyList;
  triage: readonly { project: string; waiting: number; link: string }[];
  /** "6h 30m" when they logged time here in the week, else null. */
  logged: string | null;
};

/** "Wed 2 Dec", read as the UTC date it is stored as. */
function shortDay(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

/** "Monday 30 November", the week's first day. */
function longDay(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
}

function dueWords(dueOn: string | null, today: string): string {
  if (!dueOn) return '';
  if (dueOn < today) return ` (overdue since ${shortDay(dueOn)})`;
  if (dueOn === today) return ' (due today)';
  return ` (due ${shortDay(dueOn)})`;
}

function listLines(heading: string, list: WeeklyList, more: string, today: string): string[] {
  if (list.count === 0) return [];
  const lines = list.issues.flatMap((issue) => [
    `  - ${oneLine(issue.key)} ${oneLine(issue.title)}${dueWords(issue.dueOn, today)}`,
    `    ${issue.link}`,
  ]);
  const rest = list.count - list.issues.length;
  return [
    `  ${heading} (${list.count}):`,
    ...lines,
    ...(rest > 0 ? [`  ...and ${rest} more: ${more}`] : []),
    '',
  ];
}

function sectionLines(section: WeeklySection, today: string): string[] {
  const triage = section.triage.flatMap((board) => [
    `  - ${oneLine(board.project)}: ${board.waiting === 0 ? 'nothing waiting' : `${board.waiting} waiting`}`,
    `    ${board.link}`,
  ]);
  return [
    oneLine(section.name),
    ...(section.logged ? [`  You logged ${section.logged} here.`, ''] : []),
    ...listLines('Finished in the last week', section.finished, section.link, today),
    ...listLines('Due in the coming week, or overdue', section.due, section.link, today),
    ...(triage.length ? ['  Your week on triage:', ...triage, ''] : []),
    '',
  ];
}

/** "3 finished, 2 due", or what there is of it. */
function subjectOf(sections: readonly WeeklySection[]): string {
  const finished = sections.reduce((sum, s) => sum + s.finished.count, 0);
  const due = sections.reduce((sum, s) => sum + s.due.count, 0);
  const parts = [...(finished ? [`${finished} finished`] : []), ...(due ? [`${due} due`] : [])];
  if (parts.length > 0) return `Your week in Robis: ${parts.join(', ')}`;
  if (sections.some((s) => s.triage.length > 0)) return 'Your week in Robis: your turn on triage';
  return 'Your week in Robis';
}

/**
 * The summary for the week starting `week` (its Monday, `YYYY-MM-DD`), with
 * due days told against `today`, the day it is sent.
 */
export function weeklySummaryMail(
  to: string,
  days: { week: string; today: string },
  sections: readonly WeeklySection[],
  links: { unsubscribe: string; settings: string },
): Mail {
  return {
    to,
    subject: subjectOf(sections),
    text: [
      `Your week in Robis, from ${longDay(days.week)}.`,
      '',
      ...sections.flatMap((section) => sectionLines(section, days.today)),
      ...footer(links, 'the weekly summary').slice(1),
    ].join('\n'),
    headers: unsubscribeHeaders(links.unsubscribe),
  };
}
