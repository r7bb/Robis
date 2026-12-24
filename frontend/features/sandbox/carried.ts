import { boardHref } from '../../lib/links.ts';
import type { Draft } from '../automations/rule-draft.ts';
import { carriedTitle } from './carried-issue.ts';
import { afterSandboxHref, carriedPlan } from './carried-plan.ts';
import { automationsWithRuleHref, carriedRule, carriedRuleSentence } from './carried-rule.ts';

/**
 * What a visitor brought from one of the landing's demos to the try page:
 * a drafted plan's description, a rule, or an issue title. At most one;
 * the new sandbox opens where that one can be carried on.
 */
export type Carried =
  | { kind: 'plan'; text: string }
  | { kind: 'rule'; rule: Draft }
  | { kind: 'issue'; title: string };

/** The one thing the try page's address carries, or null. */
export function readCarried(hash: string): Carried | null {
  const rule = carriedRule(hash);
  if (rule) return { kind: 'rule', rule };
  const title = carriedTitle(hash);
  if (title) return { kind: 'issue', title };
  const text = carriedPlan(hash);
  return text ? { kind: 'plan', text } : null;
}

/** Where a new sandbox opens for what was carried: the planner, the rules page or the board. */
export function carriedDestination(
  workspaceId: string,
  projectId: string,
  carried: Carried | null,
): string {
  switch (carried?.kind) {
    case 'rule':
      return automationsWithRuleHref(workspaceId, carried.rule);
    case 'issue':
      return boardHref(workspaceId, projectId, { compose: true, title: carried.title });
    case 'plan':
      return afterSandboxHref(workspaceId, projectId, carried.text);
    default:
      return boardHref(workspaceId, projectId);
  }
}

/** What the try page says about what was carried: a heading, the thing itself, and what happens. */
export function carriedNote(carried: Carried): { heading: string; body: string; next: string } {
  switch (carried.kind) {
    case 'plan':
      return {
        heading: 'Your plan comes with you',
        body: carried.text,
        next: 'The planner opens with it, ready to assign and put on the board.',
      };
    case 'rule':
      return {
        heading: 'Your rule comes with you',
        body: carriedRuleSentence(carried.rule),
        next: "The rules page opens with it filled in, to try on the demo board's last two weeks.",
      };
    case 'issue':
      return {
        heading: 'Your issue comes with you',
        body: carried.title,
        next: "The board opens with it in the new issue field, where the duplicate finder checks it against the demo board's own issues.",
      };
  }
}
