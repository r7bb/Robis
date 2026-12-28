import { DECISION_TITLE_MAX } from './decisions.ts';
import { can, type Role } from './rbac.ts';

/**
 * Retrospectives: a board's team looks back on a cycle or a milestone in
 * three columns, Went well, Didn't go well and Try next. Members add short
 * cards and +1 them (once each); any card can become an issue or a
 * decision, and then shows it. Closed, it reads as it was left. Pure, so
 * the server and the web app decide the same way.
 */

/** The three columns, in the order shown. */
export const RETRO_COLUMNS = ['went_well', 'went_badly', 'try_next'] as const;
export type RetroColumn = (typeof RETRO_COLUMNS)[number];

/** What a retrospective looks back on. */
export const RETRO_SUBJECT_KINDS = ['cycle', 'milestone'] as const;
export type RetroSubjectKind = (typeof RETRO_SUBJECT_KINDS)[number];

/** The longest a card may be: a line or two, not an essay. */
export const RETRO_CARD_MAX = 280;
/** The most cards one retrospective holds. */
export const RETRO_CARDS_MAX = 300;
/** Cards and +1s one person may add in a minute: a meeting's pace, not a script's. */
export const RETRO_WRITES_PER_MINUTE = 60;

/** The longest an issue's title may be (`createIssueSchema`). */
const ISSUE_TITLE_MAX = 200;

/** What can be done to a retrospective. */
export type RetroAction = 'read' | 'write' | 'close' | 'make_issue' | 'make_decision';

/** Who is acting: their role, whether an agent, and whether the course team's observer. */
export type RetroActor = { role: Role; agent: boolean; observer: boolean };

/**
 * Whether `actor` may do `action` to a retrospective, closed or not.
 *
 * - It is read by anyone who may read the board's issues, guests too, but
 *   never by a course team's observer: who wrote which card is the team's
 *   own, and the observer reads counts only.
 * - Cards are added and +1'd, and it is started and closed, by whoever may
 *   edit the board's issues. A card becomes an issue for whoever may file
 *   one, and a decision for whoever may propose one.
 * - An agent reads, and nothing more: a retrospective is the people's own word.
 * - Closed, it is read and nothing else.
 */
export function mayActOnRetro(actor: RetroActor, closed: boolean, action: RetroAction): boolean {
  if (actor.observer || !can(actor.role, 'issue:read')) return false;
  if (action === 'read') return true;
  if (actor.agent || closed) return false;
  switch (action) {
    case 'write':
    case 'close':
      return can(actor.role, 'issue:update');
    case 'make_issue':
      return can(actor.role, 'issue:create');
    case 'make_decision':
      return can(actor.role, 'decision:propose');
  }
}

/** A card as the columns order it. */
export type RetroCardOrder = {
  id: string;
  column: RetroColumn;
  votes: number;
  createdAt: string;
};

/**
 * The cards in their columns: in each, the most +1'd first, then the
 * oldest, then by id, so everyone sees the same order.
 */
export function retroColumns<T extends RetroCardOrder>(
  cards: readonly T[],
): Record<RetroColumn, T[]> {
  const sorted = [...cards].sort(
    (a, b) =>
      b.votes - a.votes || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
  return {
    went_well: sorted.filter((card) => card.column === 'went_well'),
    went_badly: sorted.filter((card) => card.column === 'went_badly'),
    try_next: sorted.filter((card) => card.column === 'try_next'),
  };
}

/** One line of a card's words, cut to `max` with an ellipsis when cut. */
function firstLine(body: string, max: number): string {
  const line = body.replace(/\s+/g, ' ').trim();
  return line.length <= max ? line : `${line.slice(0, max - 1).trimEnd()}…`;
}

/** The title of the issue a card becomes. */
export const retroIssueTitle = (body: string) => firstLine(body, ISSUE_TITLE_MAX);

/** The title of the decision a card becomes. */
export const retroDecisionTitle = (body: string) => firstLine(body, DECISION_TITLE_MAX);
