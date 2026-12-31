import type { Locale } from './locales.ts';
import type { QuorumRule } from './motions.ts';
import type { OrgDateRule } from './org-dates.ts';
import { can, ROLES } from './rbac.ts';

/**
 * Organization mode (O8), without a database: the one switch "This is a
 * member organization", and the two templates an admin may start from: an
 * association (stored as `club`) and a board (stored as
 * `student_government`, the id kept so existing workspaces read the same).
 *
 * Organization mode turns on, together, what a group that changes its
 * leaders every year needs: seats with terms and a binder each (O1, O2),
 * handovers between holders (O3), motions and votes in meetings (O4),
 * minutes approved by motion (O5) and the organization calendar (O7).
 * Turning it off hides those parts again and deletes nothing; turning it
 * on brings them back as they were.
 *
 * A template is a starting point, not a rule: seats with a binder each, a
 * year of generic dates (every one to be moved to the organization's own
 * day), and for a board its quorum. Applying one again adds only
 * what is missing, matched by name, so it never makes a second President.
 */

export const ORGANIZATION_TEMPLATES = ['club', 'student_government'] as const;
export type OrganizationTemplate = (typeof ORGANIZATION_TEMPLATES)[number];

/**
 * The roles on an organization's roster, as the dues, attendance and service hours
 * records and the sign-up reminder read it: those who may file
 * reimbursements, members and up. Only people are on it, never an agent;
 * each reader checks that beside the role.
 */
export const ROSTER_ROLES = ROLES.filter((role) => can(role, 'reimbursement:file'));

/** Whether seats, handovers, motions, minutes and yearly dates are offered here. */
export function seatsAvailable(workspace: { organizationMode: boolean }): boolean {
  return workspace.organizationMode;
}

type Words = Readonly<Record<Locale, string>>;

type SeatPlan = {
  /** How the template's dates name the seat they belong to. */
  key: string;
  name: Words;
  description: Words;
  voting: boolean;
};

type DatePlan = {
  name: Words;
  notes: Words;
  rule: OrgDateRule;
  /** Days ahead the heads up comes. */
  leadDays: number;
  /** The seat it belongs to, by key; null for the whole organization. */
  seat: string | null;
};

type TemplatePlan = {
  seats: readonly SeatPlan[];
  dates: readonly DatePlan[];
  /** Set only where the workspace has no quorum rule yet. */
  quorum: QuorumRule | null;
};

const MOVE_IT: Words = {
  en: 'A starting date: move it to your organization’s own day.',
  es: 'Una fecha de partida: muévela al día de tu organización.',
};

const PRESIDENT: Omit<SeatPlan, 'voting'> = {
  key: 'president',
  name: { en: 'President', es: 'Presidencia' },
  description: {
    en: 'Leads the group, chairs its meetings and speaks for it.',
    es: 'Dirige el grupo, preside sus reuniones y habla en su nombre.',
  },
};

const TREASURER: Omit<SeatPlan, 'voting'> = {
  key: 'treasurer',
  name: { en: 'Treasurer', es: 'Tesorería' },
  description: {
    en: 'Keeps the budget and the accounts, and asks for funding.',
    es: 'Lleva el presupuesto y las cuentas, y pide la financiación.',
  },
};

const SECRETARY: Omit<SeatPlan, 'voting'> = {
  key: 'secretary',
  name: { en: 'Secretary', es: 'Secretaría' },
  description: {
    en: 'Writes the minutes and keeps the group’s records.',
    es: 'Redacta las actas y guarda los registros del grupo.',
  },
};

/** The first Monday of September: a usual time to file the year's return. */
const ANNUAL_RETURN: OrgDateRule = { kind: 'weekday', month: 9, weekday: 1, nth: 1 };
/** The second Wednesday of September. */
const GENERAL_MEETING: OrgDateRule = { kind: 'weekday', month: 9, weekday: 3, nth: 2 };
/** The last working day of October. */
const BUDGET: OrgDateRule = { kind: 'workday', month: 10, nth: -1 };

const annualReturn = (seat: string): DatePlan => ({
  name: { en: 'File the annual return', es: 'Presentar la memoria anual' },
  notes: MOVE_IT,
  rule: ANNUAL_RETURN,
  leadDays: 14,
  seat,
});

const generalMeeting = (seat: string): DatePlan => ({
  name: { en: 'Annual general meeting', es: 'Asamblea general anual' },
  notes: MOVE_IT,
  rule: GENERAL_MEETING,
  leadDays: 21,
  seat,
});

const budget: DatePlan = {
  name: { en: 'Next year’s budget due', es: 'Presupuesto del próximo año' },
  notes: MOVE_IT,
  rule: BUDGET,
  leadDays: 14,
  seat: 'treasurer',
};

const elections = (rule: OrgDateRule): DatePlan => ({
  name: { en: 'Elections', es: 'Elecciones' },
  notes: MOVE_IT,
  rule,
  leadDays: 21,
  seat: null,
});

const training = (rule: OrgDateRule): DatePlan => ({
  name: { en: 'Induction for new officers', es: 'Acogida de los nuevos cargos' },
  notes: MOVE_IT,
  rule,
  leadDays: 14,
  seat: 'president',
});

const director = (n: number): SeatPlan => ({
  key: `director-${n}`,
  name: { en: `Director ${n}`, es: `Vocalía ${n}` },
  description: {
    en: 'Sits on the board, and moves and votes on motions.',
    es: 'Forma parte de la junta, y presenta y vota mociones.',
  },
  voting: true,
});

const PLANS: Readonly<Record<OrganizationTemplate, TemplatePlan>> = {
  // An association's officers decide together, so each holds a vote.
  club: {
    seats: [
      { ...PRESIDENT, voting: true },
      { ...TREASURER, voting: true },
      { ...SECRETARY, voting: true },
      {
        key: 'events',
        name: { en: 'Events lead', es: 'Responsable de eventos' },
        description: {
          en: 'Plans the group’s events and its annual general meeting.',
          es: 'Organiza los eventos del grupo y su asamblea general anual.',
        },
        voting: true,
      },
    ],
    dates: [
      annualReturn('secretary'),
      generalMeeting('events'),
      budget,
      // The second Tuesday of April, then the first Monday of May.
      elections({ kind: 'weekday', month: 4, weekday: 2, nth: 2 }),
      training({ kind: 'weekday', month: 5, weekday: 1, nth: 1 }),
    ],
    quorum: null,
  },
  // The officers run the organization; the directors vote on its motions.
  student_government: {
    seats: [
      { ...PRESIDENT, voting: false },
      {
        key: 'vice-president',
        name: { en: 'Vice president', es: 'Vicepresidencia' },
        description: {
          en: 'Stands in for the President and leads the group’s committees.',
          es: 'Sustituye a la Presidencia y dirige las comisiones del grupo.',
        },
        voting: false,
      },
      { ...TREASURER, voting: false },
      { ...SECRETARY, voting: false },
      director(1),
      director(2),
      director(3),
    ],
    dates: [
      annualReturn('secretary'),
      generalMeeting('president'),
      budget,
      // The second Tuesday of March, then the first Monday of April.
      elections({ kind: 'weekday', month: 3, weekday: 2, nth: 2 }),
      training({ kind: 'weekday', month: 4, weekday: 1, nth: 1 }),
    ],
    quorum: { kind: 'majority' },
  },
};

export type TemplateSeat = { name: string; description: string; voting: boolean };
export type TemplateDate = {
  name: string;
  notes: string;
  rule: OrgDateRule;
  leadDays: number;
  /** The template seat's name it belongs to; null for the whole organization. */
  seatName: string | null;
};

/** A template in one language: its seats, its dates and its quorum, if any. */
export function organizationTemplate(
  id: OrganizationTemplate,
  locale: Locale = 'en',
): { seats: TemplateSeat[]; dates: TemplateDate[]; quorum: QuorumRule | null } {
  const plan = PLANS[id];
  const nameOf = new Map(plan.seats.map((seat) => [seat.key, seat.name[locale]]));
  return {
    seats: plan.seats.map((seat) => ({
      name: seat.name[locale],
      description: seat.description[locale],
      voting: seat.voting,
    })),
    dates: plan.dates.map((date) => ({
      name: date.name[locale],
      notes: date.notes[locale],
      rule: date.rule,
      leadDays: date.leadDays,
      seatName: date.seat === null ? null : (nameOf.get(date.seat) ?? null),
    })),
    quorum: plan.quorum,
  };
}

/** What applying a template added; nothing, when it had all been added before. */
export type TemplateApplied = {
  template: OrganizationTemplate;
  seatsAdded: number;
  datesAdded: number;
  quorumSet: boolean;
};
