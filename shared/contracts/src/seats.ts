import type { Locale } from './locales.ts';

/**
 * Seats and terms (organization mode, O1) and their binders (O2), without
 * a database or React: the limits, the calendar sums a term needs, and the
 * words a new binder starts with.
 *
 * A seat is a role a group fills for a term (President, Treasurer). People
 * hold it through terms, one holder at a time; the current holder is the
 * one whose term covers today. Issues, decisions and documents can be
 * owned by a seat, and are shown as owned by its current holder, so a
 * change of holder moves them without touching them.
 */

/** The longest a seat's name may be. */
export const SEAT_NAME_MAX = 80;
/** The longest line on what a seat is for. */
export const SEAT_DESCRIPTION_MAX = 500;
/** The longest its duties may be. */
export const SEAT_DUTIES_MAX = 4000;
/** How long a term runs when nobody says otherwise, in months. */
export const SEAT_TERM_MONTHS_DEFAULT = 12;
/** The longest usual term a seat takes, in months: four years. */
export const SEAT_TERM_MONTHS_MAX = 48;
/** The most seats in use one workspace keeps: far more than any group fills. */
export const SEATS_PER_WORKSPACE = 200;
/** The most of each kind a seat's page lists of what it owns, and of its past terms. */
export const SEAT_PAGE_ITEMS_MAX = 50;

/** What a seat can own. */
export const SEAT_OWNED_KINDS = ['issue', 'decision', 'document'] as const;
export type SeatOwnedKind = (typeof SEAT_OWNED_KINDS)[number];

/**
 * Whether seats are offered in this workspace. The one switch for them:
 * organization mode (O8) will answer from the workspace's setting, and
 * every caller (the More page, the API's seat routes) already asks here.
 * Until then, everywhere.
 */
export function seatsAvailable(_workspace: { id: string }): boolean {
  return true;
}

const DAY_MS = 86_400_000;

/** A calendar day, `2026-12-29`, as midnight UTC. */
function dayStart(day: string): number {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  return Date.UTC(year, month - 1, date);
}

const asDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Today, as the day a term is read against: the UTC calendar day. A seat
 * changes hands at midnight UTC wherever its people are.
 */
export function seatToday(now: Date = new Date()): string {
  return asDay(now.getTime());
}

/** The day before `day`. */
export function dayBefore(day: string): string {
  return asDay(dayStart(day) - DAY_MS);
}

/**
 * The last day of a term that starts on `startsOn` and runs `months`
 * months: the day before the same date that many months on, or before the
 * month's last day where it has no such date (from 31 January, one month
 * runs to 27 February, the day before the 28th).
 */
export function termEndOn(startsOn: string, months: number): string {
  const [year, month, date] = startsOn.split('-').map(Number) as [number, number, number];
  const index = month - 1 + months;
  const endYear = year + Math.floor(index / 12);
  const endMonth = index % 12;
  const lastDate = new Date(Date.UTC(endYear, endMonth + 1, 0)).getUTCDate();
  return dayBefore(asDay(Date.UTC(endYear, endMonth, Math.min(date, lastDate))));
}

/** Whether a term from `startsOn` to `endsOn`, both days included, covers `day`. */
export function termCovers(term: { startsOn: string; endsOn: string }, day: string): boolean {
  return term.startsOn <= day && day <= term.endsOn;
}

/** Whether two terms share a day. */
export function termsOverlap(
  a: { startsOn: string; endsOn: string },
  b: { startsOn: string; endsOn: string },
): boolean {
  return a.startsOn <= b.endsOn && b.startsOn <= a.endsOn;
}

/** A seat's page inside the web app, for a link in its binder. */
export function seatPath(workspaceId: string, seatId: string): string {
  return `/workspaces/${workspaceId}/seats/${seatId}`;
}

type BinderWords = {
  title: (seat: string) => string;
  intro: (seat: string) => string;
  sections: readonly { heading: string; lines: readonly string[] }[];
  owns: { heading: string; line: string; link: string };
};

/**
 * The binder template (O2), in each language: how to do the job, contacts,
 * recurring dates, where passwords are kept (never here), and a link to
 * what the seat owns. Plain Markdown, as every text document is.
 */
const BINDER: Record<Locale, BinderWords> = {
  en: {
    title: (seat) => `Binder: ${seat}`,
    intro: (seat) =>
      `What the next ${seat} needs to know. Keep it up to date while you hold the seat: whoever comes after you starts here.`,
    sections: [
      {
        heading: 'How to do the job',
        lines: [
          '- What a usual week or month looks like.',
          '- How each recurring task is done, step by step.',
          '- What you would do differently, and what to watch for.',
        ],
      },
      {
        heading: 'Contacts',
        lines: [
          '- Who you work with, inside the group and outside it, and what each is for.',
          '- Who to ask when something goes wrong.',
        ],
      },
      {
        heading: 'Recurring dates',
        lines: [
          '- Deadlines, renewals, elections and events that come round each year, with their usual month.',
        ],
      },
      {
        heading: 'Where passwords are kept',
        lines: [
          'Passwords are NOT kept in this binder. Write here only where they are kept instead (for example, the group’s password manager, and who can open it).',
        ],
      },
    ],
    owns: {
      heading: 'What this seat owns',
      line: 'The issues, decisions and documents this seat owns are listed on its page:',
      link: 'Open the seat’s page',
    },
  },
  es: {
    title: (seat) => `Carpeta: ${seat}`,
    intro: (seat) =>
      `Lo que necesita saber quien ocupe ${seat} después. Mantenla al día mientras ocupes el cargo: quien venga detrás empieza aquí.`,
    sections: [
      {
        heading: 'Cómo hacer el trabajo',
        lines: [
          '- Cómo es una semana o un mes normal.',
          '- Cómo se hace cada tarea que se repite, paso a paso.',
          '- Qué harías de otra forma y a qué hay que estar atento.',
        ],
      },
      {
        heading: 'Contactos',
        lines: [
          '- Con quién trabajas, dentro y fuera del grupo, y para qué es cada contacto.',
          '- A quién preguntar cuando algo sale mal.',
        ],
      },
      {
        heading: 'Fechas que se repiten',
        lines: [
          '- Plazos, renovaciones, elecciones y actos que vuelven cada año, con su mes habitual.',
        ],
      },
      {
        heading: 'Dónde se guardan las contraseñas',
        lines: [
          'Las contraseñas NO se guardan en esta carpeta. Escribe aquí solo dónde se guardan (por ejemplo, el gestor de contraseñas del grupo y quién puede abrirlo).',
        ],
      },
    ],
    owns: {
      heading: 'Lo que es de este cargo',
      line: 'Las incidencias, decisiones y documentos de este cargo están en su página:',
      link: 'Abrir la página del cargo',
    },
  },
};

/**
 * The binder template's section headings in a language, in order, the
 * owns heading last: what a handover's checklist walks through when a
 * seat's binder is gone or has no headings of its own.
 */
export function binderHeadings(locale: Locale = 'en'): string[] {
  const words = BINDER[locale];
  return [...words.sections.map((section) => section.heading), words.owns.heading];
}

/** A new binder's title: `Binder: Treasurer`. */
export function binderTitle(seatName: string, locale: Locale = 'en'): string {
  return BINDER[locale].title(seatName);
}

/** The words a new seat's binder starts with, as Markdown, linking to the seat's page. */
export function binderText(
  seat: { name: string; workspaceId: string; id: string },
  locale: Locale = 'en',
): string {
  const words = BINDER[locale];
  const blocks = [
    `# ${words.title(seat.name)}`,
    words.intro(seat.name),
    ...words.sections.map((section) => [`## ${section.heading}`, ...section.lines].join('\n\n')),
    [
      `## ${words.owns.heading}`,
      `${words.owns.line} [${words.owns.link}](${seatPath(seat.workspaceId, seat.id)})`,
    ].join('\n\n'),
  ];
  return `${blocks.join('\n\n')}\n`;
}
