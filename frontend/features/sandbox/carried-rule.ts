import type { IssuePriority, IssueStatus } from '@robis/shared';
import type { Draft } from '../automations/rule-draft.ts';
import {
  PRIORITY_NAMES,
  STATUS_NAMES,
  TOY_COMMENT_MAX,
  toySentence,
} from '../landing/make-a-rule-model.ts';
import { carriedLine } from './carry-text.ts';

/**
 * A rule made in "Make a rule" on the landing, carried into a new sandbox
 * so its rules page opens with the form filled in. Like a carried plan it
 * travels after the `#` of the try page's address, which a browser never
 * sends; the rules page then takes the same fields as its query.
 *
 * Only what the landing can make comes back: a condition on priority or a
 * label, and setting the status or priority, assigning or commenting.
 * Anything else, or a value outside those lists, carries nothing. An
 * assign rule arrives with nobody chosen, since the landing's sample
 * people are not in a sandbox.
 */

const MARK = 'rule';
/** The longest label name carried; the landing's are a single word. */
const LABEL_MAX = 40;

const FIELDS = ['', 'priority', 'label'] as const;
const ACTIONS = ['set_status', 'set_priority', 'assign', 'comment'] as const;
const isStatus = (value: string): value is IssueStatus => value in STATUS_NAMES;
const isPriority = (value: string): value is IssuePriority => value in PRIORITY_NAMES;

/** The rule's fields as address parameters. */
export function ruleParams(draft: Draft): URLSearchParams {
  return new URLSearchParams({
    carry: MARK,
    field: draft.field,
    value: draft.value,
    action: draft.action,
    text: draft.action === 'assign' ? '' : draft.text,
  });
}

/** The try page, carrying a rule for the sandbox's rules page. */
export function tryWithRuleHref(draft: Draft): string {
  return `/try#${ruleParams(draft)}`;
}

/** A sandbox's rules page with the carried rule in its new-rule form. */
export function automationsWithRuleHref(workspaceId: string, draft: Draft): string {
  return `/workspaces/${workspaceId}/automations?${ruleParams(draft)}`;
}

function conditionOf(field: string, raw: string): Pick<Draft, 'field' | 'value'> | null {
  if (field === '') return { field: '', value: '' };
  if (field === 'priority') return isPriority(raw) ? { field, value: raw } : null;
  if (field !== 'label') return null;
  const value = carriedLine(raw, LABEL_MAX);
  return value ? { field, value } : null;
}

function actionOf(action: string, raw: string): Pick<Draft, 'action' | 'text'> | null {
  switch (action) {
    case 'set_status':
      return isStatus(raw) ? { action, text: raw } : null;
    case 'set_priority':
      return isPriority(raw) ? { action, text: raw } : null;
    case 'assign':
      return { action, text: '' };
    case 'comment': {
      const text = carriedLine(raw, TOY_COMMENT_MAX);
      return text ? { action, text } : null;
    }
    default:
      return null;
  }
}

/**
 * The rule an address carries, after `#` or `?`, or null when it carries
 * none or one the landing could not have made.
 */
export function carriedRule(search: string): Draft | null {
  const params = new URLSearchParams(search.replace(/^[#?]/, ''));
  if (params.get('carry') !== MARK) return null;
  const field = params.get('field') ?? '';
  const action = params.get('action') ?? '';
  if (!(FIELDS as readonly string[]).includes(field)) return null;
  if (!(ACTIONS as readonly string[]).includes(action)) return null;
  const when = conditionOf(field, params.get('value') ?? '');
  const then = actionOf(action, params.get('text') ?? '');
  if (!when || !then) return null;
  return { name: '', trigger: 'issue.created', ...when, ...then };
}

/** The carried rule in a sentence; an assign rule's person is left for the visitor to choose. */
export function carriedRuleSentence(draft: Draft): string {
  return toySentence(draft).replace('leave it unassigned', 'assign it to whoever you choose');
}
