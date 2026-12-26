import type { Mail } from './mailer.ts';
import { footer, oneLine, unsubscribeHeaders } from './messages.ts';
import { dateTag, type MailLocale, type Words, wordsFor } from './words.ts';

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
function shortDay(day: string, locale: MailLocale): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString(dateTag(locale), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

/** "Monday 30 November", the week's first day. */
function longDay(day: string, locale: MailLocale): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString(dateTag(locale), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
}

/** What the mail is said in: its words, and the language its days are written in. */
type Voice = { w: Words; locale: MailLocale };

function dueWords(dueOn: string | null, today: string, { w, locale }: Voice): string {
  if (!dueOn) return '';
  if (dueOn < today) return w.t('weekly.overdueSince', { day: shortDay(dueOn, locale) });
  if (dueOn === today) return w.t('weekly.dueToday');
  return w.t('weekly.dueOn', { day: shortDay(dueOn, locale) });
}

function listLines(
  heading: string,
  list: WeeklyList,
  more: string,
  today: string,
  voice: Voice,
): string[] {
  if (list.count === 0) return [];
  const lines = list.issues.flatMap((issue) => [
    `  - ${oneLine(issue.key)} ${oneLine(issue.title)}${dueWords(issue.dueOn, today, voice)}`,
    `    ${issue.link}`,
  ]);
  const rest = list.count - list.issues.length;
  return [
    `  ${heading} (${list.count}):`,
    ...lines,
    ...(rest > 0 ? [voice.w.t('weekly.more', { count: rest, link: more })] : []),
    '',
  ];
}

function sectionLines(section: WeeklySection, today: string, voice: Voice): string[] {
  const { w } = voice;
  const triage = section.triage.flatMap((board) => [
    `  - ${oneLine(board.project)}: ${board.waiting === 0 ? w.t('weekly.nothingWaiting') : w.t('weekly.waiting', { count: board.waiting })}`,
    `    ${board.link}`,
  ]);
  return [
    oneLine(section.name),
    ...(section.logged ? [w.t('weekly.logged', { logged: section.logged }), ''] : []),
    ...listLines(w.t('weekly.finishedHeading'), section.finished, section.link, today, voice),
    ...listLines(w.t('weekly.dueHeading'), section.due, section.link, today, voice),
    ...(triage.length ? [w.t('weekly.triageHeading'), ...triage, ''] : []),
    '',
  ];
}

/** "3 finished, 2 due", or what there is of it. */
function subjectOf(sections: readonly WeeklySection[], w: Words): string {
  const finished = sections.reduce((sum, s) => sum + s.finished.count, 0);
  const due = sections.reduce((sum, s) => sum + s.due.count, 0);
  const parts = [
    ...(finished ? [w.plural('weekly.finished', finished)] : []),
    ...(due ? [w.plural('weekly.due', due)] : []),
  ];
  if (parts.length > 0) return w.t('weekly.subjectWith', { parts: parts.join(', ') });
  if (sections.some((s) => s.triage.length > 0)) {
    return w.t('weekly.subjectWith', { parts: w.t('weekly.triageTurn') });
  }
  return w.t('weekly.subject');
}

/**
 * The summary for the week starting `week` (its Monday, `YYYY-MM-DD`), with
 * due days told against `today`, the day it is sent, in its reader's language.
 */
export function weeklySummaryMail(
  to: string,
  days: { week: string; today: string },
  sections: readonly WeeklySection[],
  links: { unsubscribe: string; settings: string },
  locale: MailLocale = 'en',
): Mail {
  const voice: Voice = { w: wordsFor(locale), locale };
  return {
    to,
    subject: subjectOf(sections, voice.w),
    text: [
      voice.w.t('weekly.from', { day: longDay(days.week, locale) }),
      '',
      ...sections.flatMap((section) => sectionLines(section, days.today, voice)),
      ...footer(links, 'weekly', locale).slice(1),
    ].join('\n'),
    headers: unsubscribeHeaders(links.unsubscribe),
  };
}
