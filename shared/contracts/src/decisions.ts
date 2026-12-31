import { canonicalZone, wallOf } from './calendar.ts';
import { can, type Role } from './rbac.ts';

/**
 * Decisions: what a team chose, why, and what it set aside, with links to
 * where it was said. A decision is proposed, then decided by its owner or
 * an admin; from then on its statement, reasons and options never change.
 * A correction is a new decision that replaces it, which supersedes or
 * reverses the old one once it is itself decided. Pure, so the server and
 * the web app decide the same way and it is tested without either.
 */

/** Where a decision stands. Only a proposed one may still change its words. */
export const DECISION_STATES = ['proposed', 'decided', 'superseded', 'reversed'] as const;
export type DecisionState = (typeof DECISION_STATES)[number];

/** How sure the team was. A low one is the first to look at again. */
export const DECISION_CONFIDENCE = ['low', 'medium', 'high'] as const;
export type DecisionConfidence = (typeof DECISION_CONFIDENCE)[number];

/** How a newer decision replaces an older one. */
export const DECISION_REPLACE_KINDS = ['supersede', 'reverse'] as const;
export type DecisionReplaceKind = (typeof DECISION_REPLACE_KINDS)[number];

/**
 * What a decision may come from. A direct message is never one of them:
 * its words stay between the people in it.
 */
export const DECISION_SOURCE_KINDS = [
  'message',
  'thread',
  'reply',
  'meeting',
  'issue',
  'document',
  'comment',
  // A written resolution that passed (organization mode).
  'resolution',
] as const;
export type DecisionSourceKind = (typeof DECISION_SOURCE_KINDS)[number];

/** What can be done to a decision. */
export type DecisionAction = 'edit' | 'decide' | 'supersede' | 'reverse' | 'add_source' | 'follow';

/** A decision's key reads `DEC-12`, numbered per workspace. */
export const DECISION_KEY_PREFIX = 'DEC';

export const DECISION_TITLE_MAX = 120;
export const DECISION_STATEMENT_MAX = 2000;
export const DECISION_RATIONALE_MAX = 5000;
export const DECISION_OPTIONS_MAX = 10;
export const DECISION_OPTION_LABEL_MAX = 200;
export const DECISION_OPTION_REASON_MAX = 1000;
/** Sources one decision links to at most. */
export const DECISION_SOURCES_MAX = 20;
/** Decisions written in a minute by one person: someone recording a meeting, not a script. */
export const DECISIONS_PER_MINUTE = 20;

/** The row facts a decision's state is read from. */
export type DecisionFacts = {
  decidedAt: Date | string | null;
  supersededById: string | null;
  /** How the decision that replaced it did so; read only once it is replaced. */
  replacedHow: DecisionReplaceKind | null;
};

/**
 * A decision's state from its row: replaced once a newer decision that
 * names it is decided (superseded, or reversed when that one undoes it),
 * decided once it has a decided moment, proposed until then.
 */
export function decisionState(facts: DecisionFacts): DecisionState {
  if (facts.supersededById) return facts.replacedHow === 'reverse' ? 'reversed' : 'superseded';
  if (facts.decidedAt) return 'decided';
  return 'proposed';
}

/** Who is acting: their id, their role here, and whether they are an agent. */
export type DecisionActor = { id: string; role: Role; agent: boolean };

/** The people a decision names, for who may act on it. */
export type DecisionPeople = { ownerId: string | null; proposedById: string | null };

/** Whether the role is an admin's or the workspace owner's. */
const isAdmin = (role: Role) => role === 'ADMIN' || role === 'OWNER';

/**
 * Whether `actor` may do `action` to a decision in `state`.
 *
 * - Its words change only while proposed, by whoever proposed it, its
 *   owner or an admin.
 * - It is decided by its owner or an admin, and only while proposed.
 * - A decided one may be superseded or reversed by a member, which starts
 *   a new proposed decision; the old one changes only when that is decided.
 * - Sources may be added by any member at any time: they add where it came
 *   from, never change what it says.
 * - Anyone who may read it may follow it.
 *
 * Agents read and propose, and nothing here: a person decides.
 */
export function mayActOnDecision(
  state: DecisionState,
  people: DecisionPeople,
  actor: DecisionActor,
  action: DecisionAction,
): boolean {
  if (actor.agent) return false;
  const party = actor.id === people.ownerId || actor.id === people.proposedById;
  switch (action) {
    case 'edit':
      return (
        state === 'proposed' &&
        can(actor.role, 'decision:propose') &&
        (party || isAdmin(actor.role))
      );
    case 'decide':
      return (
        state === 'proposed' &&
        can(actor.role, 'decision:decide') &&
        (actor.id === people.ownerId || isAdmin(actor.role))
      );
    case 'supersede':
    case 'reverse':
      return state === 'decided' && can(actor.role, 'decision:supersede');
    case 'add_source':
      return can(actor.role, 'decision:propose');
    case 'follow':
      return can(actor.role, 'decision:read');
  }
}

/**
 * Whether `actor` keeps a decision: its owner or an admin, who may hand it
 * to someone else and set its day to look again at any time. Whoever
 * proposed it may also name its first owner while it has none, but never
 * take it from its owner (and so decide it themselves). Agents never do.
 */
export function mayKeepDecision(
  people: DecisionPeople,
  actor: DecisionActor,
  { naming = false }: { naming?: boolean } = {},
): boolean {
  if (actor.agent || !can(actor.role, 'decision:propose')) return false;
  if (isAdmin(actor.role) || actor.id === people.ownerId) return true;
  return naming && people.ownerId === null && actor.id === people.proposedById;
}

/**
 * Why deciding is refused, or null when it may go ahead: a decision that
 * replaces another needs that one still decided, since it cannot replace
 * one already replaced by something else.
 */
export function decideRefusal(
  state: DecisionState,
  replaced: { state: DecisionState } | null,
): 'not_proposed' | 'replaced_already' | null {
  if (state !== 'proposed') return 'not_proposed';
  if (replaced && replaced.state !== 'decided') return 'replaced_already';
  return null;
}

/**
 * What may change only while a decision is proposed: what it says, what
 * it weighed, how sure it was and which board it is about. Who owns it
 * and the day to look again may change at any time.
 */
export const DECISION_WORD_FIELDS = [
  'title',
  'statement',
  'rationale',
  'options',
  'confidence',
  'projectId',
] as const;

/**
 * Why an edit is refused, or null: once decided the words never change,
 * and a correction is a new decision.
 */
export function editRefusal(
  state: DecisionState,
  change: Readonly<Record<string, unknown>>,
): 'decided' | null {
  const touchesWords = DECISION_WORD_FIELDS.some((field) => change[field] !== undefined);
  return touchesWords && state !== 'proposed' ? 'decided' : null;
}

/** One option as it is hashed: in its place, chosen or set aside, and why. */
export type DecisionOptionWords = {
  position: number;
  label: string;
  chosen: boolean;
  reason: string | null;
};

/**
 * The words a decided decision commits to, as one canonical text: its
 * title, its statement, its reasons, how sure it was and its options in
 * their order. The server hashes this with SHA-256 when it is decided, and
 * hashes it again to check that nothing changed since. Key order is fixed
 * here, not left to the caller. Its board is left out: deleting a board
 * clears it, which changes nothing that was decided.
 */
export function decisionContent(words: {
  title: string;
  statement: string;
  rationale: string | null;
  confidence: DecisionConfidence;
  options: readonly DecisionOptionWords[];
}): string {
  const options = [...words.options]
    .sort((a, b) => a.position - b.position)
    .map((option) => [option.label, option.chosen, option.reason ?? null]);
  return JSON.stringify([
    'robis.decision.v1',
    words.title,
    words.statement,
    words.rationale ?? null,
    words.confidence,
    options,
  ]);
}

/** A decision's key, as `DEC-12`. */
export function decisionKey(number: number): string {
  return `${DECISION_KEY_PREFIX}-${number}`;
}

/** The number in a key like `DEC-12` or `dec-12`, or null when it is not one. */
export function decisionNumberOf(key: string): number | null {
  const match = /^DEC-(\d{1,9})$/i.exec(key.trim());
  if (!match) return null;
  const number = Number(match[1]);
  return number > 0 ? number : null;
}

/** A piece of text: plain words, or a decision key found in it. */
export type DecisionTextPart = { text: string } | { decisionKey: string };

const DECISION_KEY = /(?<![A-Za-z0-9])DEC-(\d{1,9})(?![A-Za-z0-9])/gi;

/** Split text into plain words and `DEC-12` keys, each key written in capitals. */
export function splitDecisionKeys(text: string): DecisionTextPart[] {
  const parts: DecisionTextPart[] = [];
  let last = 0;
  for (const match of text.matchAll(DECISION_KEY)) {
    const number = Number(match[1]);
    if (number <= 0) continue;
    const at = match.index ?? 0;
    if (at > last) parts.push({ text: text.slice(last, at) });
    parts.push({ decisionKey: decisionKey(number) });
    last = at + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts.length > 0 ? parts : [{ text }];
}

/** Whether a decision's revisit day has come, today being `today` (YYYY-MM-DD). */
export function revisitDue(
  decision: { revisitOn: string | null; state: DecisionState },
  today: string,
): boolean {
  if (!decision.revisitOn) return false;
  if (decision.state === 'superseded' || decision.state === 'reversed') return false;
  return decision.revisitOn <= today;
}

/** The hour, on the owner's own clock, from which a revisit day is told. */
export const REVISIT_HOUR = 9;
/** A revisit day further back than this is not told late: it was missed, not due. */
export const REVISIT_LATE_DAYS = 7;

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Whether the owner should hear of a revisit day now: on the day itself
 * from nine in the morning on their own clock (UTC when the zone is not
 * one), or on a later day within the week, so a day set in the past, or a
 * pass missed, is still told once.
 */
export function revisitDayHasCome(day: string, zone: string, now: Date): boolean {
  const wall = wallOf(now, canonicalZone(zone) ?? 'UTC');
  const today = `${wall.year}-${pad(wall.month)}-${pad(wall.day)}`;
  if (day > today) return false;
  if (day === today) return wall.hour >= REVISIT_HOUR;
  const late = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000;
  return late <= REVISIT_LATE_DAYS;
}
