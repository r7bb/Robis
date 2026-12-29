import type { DecisionState } from './decisions.ts';
import { can, type Role } from './rbac.ts';

/**
 * Recorded dissent (X1): a short objection ("I disagree because…") or
 * concern ("I commit, but watch for…") kept beside a decision. It never
 * blocks the decision, is never edited or taken back once posted, and is
 * committed to in the audit trail by a hash of its words, as a decided
 * decision's words are. Pure, so the server and the web app agree on who
 * may post one and the rule is tested without either.
 */

/** What kind of dissent: against it, or with it but wary. */
export const DECISION_DISSENT_KINDS = ['objection', 'concern'] as const;
export type DecisionDissentKind = (typeof DECISION_DISSENT_KINDS)[number];

/** Characters one dissent holds at most: a short note, not an essay. */
export const DECISION_DISSENT_MAX = 1000;
/** Dissent one person posts in a minute: someone writing, not a script. */
export const DECISION_DISSENT_PER_MINUTE = 10;
/** Dissent one person may post on one decision: enough to add to it, not to drown it. */
export const DECISION_DISSENT_PER_PERSON = 5;

/** Who is posting, as the dissent rule sees them. */
export type DissentActor = { role: Role; agent: boolean; observer: boolean };

/**
 * Whether `actor` may post dissent on a decision in `state`. Anyone who
 * reads the decision may, guests included, as they may comment: it is a
 * person's word, so never an agent's, and never the course observer's,
 * who reads a team's record and does not take part in it. A decision
 * already superseded or reversed is closed: its dissent stays, and new
 * dissent goes on the decision that replaced it.
 */
export function mayDissent(state: DecisionState, actor: DissentActor): boolean {
  if (actor.agent || actor.observer) return false;
  if (state !== 'proposed' && state !== 'decided') return false;
  return can(actor.role, 'decision:read');
}

/**
 * The words a dissent commits to, as one canonical text: its kind and its
 * words. The server hashes this with SHA-256 into the `decision.dissent_added`
 * event, so a dissent changed behind the app's back no longer matches.
 */
export function dissentContent(dissent: { kind: DecisionDissentKind; body: string }): string {
  return JSON.stringify(['robis.dissent.v1', dissent.kind, dissent.body]);
}
