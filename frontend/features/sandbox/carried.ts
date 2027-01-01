import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';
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
export function carriedNote(
  carried: Carried,
  locale: Locale = 'en',
): { heading: string; body: string; next: string } {
  switch (carried.kind) {
    case 'plan':
      return {
        heading: translate(locale, 'try.carried.planHeading'),
        body: carried.text,
        next: translate(locale, 'try.carried.planNext'),
      };
    case 'rule':
      return {
        heading: translate(locale, 'try.carried.ruleHeading'),
        body: carriedRuleSentence(carried.rule),
        next: translate(locale, 'try.carried.ruleNext'),
      };
    case 'issue':
      return {
        heading: translate(locale, 'try.carried.issueHeading'),
        body: carried.title,
        next: translate(locale, 'try.carried.issueNext'),
      };
  }
}
