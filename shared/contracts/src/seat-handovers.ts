import { shiftDay } from './auto-cycles.ts';
import type { Locale } from './locales.ts';
import { can, type Role } from './rbac.ts';
import { binderHeadings } from './seats.ts';

/**
 * Handovers between a seat's holders (organization mode, O3), without a
 * database or React: when one opens and closes, the checklist it starts
 * with, the letter to the next holder, and who may do what.
 *
 * A handover belongs to the outgoing term. It opens two weeks before that
 * term's last day (by the API's scheduled look, or an admin by hand), the
 * outgoing and incoming holders overlap until the incoming term starts,
 * and it completes on the incoming term's first day. Ownership of what the
 * seat owns follows the seat by date already (O1); completing records the
 * handover in the trail and freezes its checklist.
 */

/** How many days before the outgoing term's last day a handover opens: two weeks. */
export const SEAT_HANDOVER_LEAD_DAYS = 14;
/** Where a handover stands. */
export const SEAT_HANDOVER_STATES = ['open', 'completed', 'cancelled'] as const;
export type SeatHandoverState = (typeof SEAT_HANDOVER_STATES)[number];
/** The longest a checklist line may be. */
export const SEAT_HANDOVER_LABEL_MAX = 200;
/** The most binder sections one checklist walks through. */
export const SEAT_HANDOVER_SECTIONS_MAX = 12;
/** The most pieces of the seat's open work one checklist names. */
export const SEAT_HANDOVER_WORK_MAX = 20;
/** The longest each part of the letter to the next holder may be. */
export const SEAT_HANDOVER_LETTER_PART_MAX = 2000;

/** The day a handover for a term ending `endsOn` opens. */
export function handoverOpensOn(endsOn: string): string {
  return shiftDay(endsOn, -SEAT_HANDOVER_LEAD_DAYS);
}

/**
 * Whether a term is due its handover on `today`: from two weeks before its
 * last day (or its first day, for a shorter term) to its last day. After
 * that the seat has changed hands and there is nothing left to open.
 */
export function handoverDue(term: { startsOn: string; endsOn: string }, today: string): boolean {
  const opens = handoverOpensOn(term.endsOn);
  const from = opens > term.startsOn ? opens : term.startsOn;
  return from <= today && today <= term.endsOn;
}

/**
 * The day a handover closes: the incoming term's first day, or the day
 * after the outgoing term ends while nobody is named to follow.
 */
export function handoverClosesOn(
  from: { endsOn: string },
  to: { startsOn: string } | null,
): string {
  return to ? to.startsOn : shiftDay(from.endsOn, 1);
}

/** Whether an open handover completes on `today`: its incoming term has started. */
export function handoverCompletes(
  handover: { state: SeatHandoverState },
  to: { startsOn: string } | null,
  today: string,
): boolean {
  return handover.state === 'open' && to !== null && to.startsOn <= today;
}

const HEADING = /^##[ \t]+(.+?)[ \t#]*$/gm;

/**
 * The binder's own section headings (its `## ` lines), in order and each
 * once, at most `SEAT_HANDOVER_SECTIONS_MAX`; the template's headings when
 * the binder is gone or has none of its own.
 */
export function binderSections(text: string | null | undefined, locale: Locale = 'en'): string[] {
  const found = [...(text ?? '').matchAll(HEADING)]
    .map((match) => (match[1] ?? '').trim())
    .filter((heading) => heading.length > 0);
  const unique = [...new Set(found)];
  return (unique.length > 0 ? unique : binderHeadings(locale)).slice(0, SEAT_HANDOVER_SECTIONS_MAX);
}

/** A piece of the seat's open work, by key and title. */
export type HandoverWork = { key: string; title: string };

const CHECKLIST: Record<
  Locale,
  {
    section: (heading: string) => string;
    work: (item: HandoverWork) => string;
    dues: (period: string) => string;
    budget: (name: string) => string;
  }
> = {
  en: {
    section: (heading) => `Go through “${heading}” in the binder together`,
    work: ({ key, title }) => `Hand on ${key}: ${title}`,
    dues: (period) => `Hand on the “${period}” dues record`,
    budget: (name) => `Hand on the “${name}” budget`,
  },
  es: {
    section: (heading) => `Repasad juntos «${heading}» de la carpeta`,
    work: ({ key, title }) => `Pasar ${key}: ${title}`,
    dues: (period) => `Pasar el registro de cuotas «${period}»`,
    budget: (name) => `Pasar el presupuesto «${name}»`,
  },
};

/** A line cut to the longest a checklist line may be, with an ellipsis when cut. */
function clip(line: string): string {
  if (line.length <= SEAT_HANDOVER_LABEL_MAX) return line;
  return `${line.slice(0, SEAT_HANDOVER_LABEL_MAX - 1).trimEnd()}…`;
}

/**
 * A handover's checklist, in the outgoing holder's language: each binder
 * section to go through together, then each piece of the seat's open
 * work to hand on, at most `SEAT_HANDOVER_WORK_MAX` of those; for the
 * paying seat, then each dues record and each budget in use by name (never their counts,
 * which only whoever keeps the record sees).
 */
export function handoverChecklist(
  {
    sections,
    work,
    dues = [],
    budgets = [],
  }: {
    sections: readonly string[];
    work: readonly HandoverWork[];
    dues?: readonly string[];
    budgets?: readonly string[];
  },
  locale: Locale = 'en',
): string[] {
  const words = CHECKLIST[locale];
  return [
    ...sections.slice(0, SEAT_HANDOVER_SECTIONS_MAX).map(words.section),
    ...work.slice(0, SEAT_HANDOVER_WORK_MAX).map(words.work),
    ...dues.slice(0, SEAT_HANDOVER_WORK_MAX).map(words.dues),
    ...budgets.slice(0, SEAT_HANDOVER_WORK_MAX).map(words.budget),
  ].map(clip);
}

/** Who is acting on a handover: their role, and whether an agent. */
export type HandoverActor = { userId: string; role: Role; agent: boolean };

/**
 * Whether someone may open or cancel a handover and choose whether access
 * goes at the end: an admin or owner, never an agent.
 */
export function mayManageHandover(actor: HandoverActor): boolean {
  return !actor.agent && can(actor.role, 'seat:manage');
}

/**
 * Whether someone may tick its checklist and link its retrospective: the
 * outgoing or incoming holder, while still a member above guest, or an
 * admin. Never an agent, a guest or a course team's observer (a guest).
 */
export function mayTickHandover(
  actor: HandoverActor,
  holders: { fromUserId: string | null; toUserId: string | null },
): boolean {
  if (actor.agent || actor.role === 'GUEST') return false;
  if (mayManageHandover(actor)) return true;
  return actor.userId === holders.fromUserId || actor.userId === holders.toUserId;
}

/** The letter's three parts, as the outgoing holder wrote them. */
export type HandoverLetter = { wentWell: string; stop: string; watch: string };

const LETTER: Record<
  Locale,
  { title: (seat: string) => string; parts: Record<keyof HandoverLetter, string> }
> = {
  en: {
    title: (seat) => `Letter to the next ${seat}`,
    parts: { wentWell: 'What went well', stop: 'What to stop', watch: 'What to watch' },
  },
  es: {
    title: (seat) => `Carta para quien ocupe ${seat} después`,
    parts: {
      wentWell: 'Lo que fue bien',
      stop: 'Lo que conviene dejar de hacer',
      watch: 'A qué estar atento',
    },
  },
};

/** The letter's title: `Letter to the next Treasurer`. */
export function letterTitle(seatName: string, locale: Locale = 'en'): string {
  return LETTER[locale].title(seatName);
}

/** The letter as Markdown: its title, then each part under its heading. */
export function letterText(
  seatName: string,
  letter: HandoverLetter,
  locale: Locale = 'en',
): string {
  const words = LETTER[locale];
  const parts = (['wentWell', 'stop', 'watch'] as const).map(
    (part) => `## ${words.parts[part]}\n\n${letter[part].trim()}`,
  );
  return `${[`# ${words.title(seatName)}`, ...parts].join('\n\n')}\n`;
}
