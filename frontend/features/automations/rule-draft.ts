import type { AutomationAction, AutomationCondition } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { translate } from '../../lib/i18n/translate.ts';
import type { Rule } from './rule-model.ts';

/**
 * The rule form's state: a name, a trigger, at most one condition (a field
 * that is a value) and one action with its one free field. A saved rule
 * the form can say in full turns back into a draft for editing; one it
 * cannot (two conditions, say, made through the API) is not offered, so an
 * edit never drops part of a rule unseen.
 */

export type Draft = {
  name: string;
  trigger: Rule['trigger'];
  field: '' | 'status' | 'priority' | 'label' | 'title';
  value: string;
  action: AutomationAction['kind'];
  text: string;
};

export const START: Draft = {
  name: '',
  trigger: 'issue.created',
  field: '',
  value: '',
  action: 'set_priority',
  text: '',
};

const FORM_FIELDS: readonly Draft['field'][] = ['status', 'priority', 'label', 'title'];

/** The form's one condition, when it has a field and a value. */
export function conditionsOf(draft: Draft): AutomationCondition[] {
  return draft.field && draft.value ? [{ field: draft.field, op: 'is', value: draft.value }] : [];
}

/** The action the form describes, from its one free field. */
export function actionOf(draft: Draft): AutomationAction {
  switch (draft.action) {
    case 'set_status':
      return { kind: 'set_status', status: (draft.text || 'IN_PROGRESS') as never };
    case 'set_priority':
      return { kind: 'set_priority', priority: (draft.text || 'HIGH') as never };
    case 'comment':
      return { kind: 'comment', body: draft.text };
    case 'notify':
      return { kind: 'notify', who: 'assignee', message: draft.text };
    case 'webhook':
      return { kind: 'webhook', url: draft.text };
    default:
      return { kind: 'assign', userId: draft.text || null };
  }
}

/** The action's free field, or null when the form cannot say this action. */
function textOf(action: AutomationAction): string | null {
  switch (action.kind) {
    case 'set_status':
      return action.status;
    case 'set_priority':
      return action.priority;
    case 'comment':
      return action.body;
    case 'notify':
      return action.who === 'assignee' ? action.message : null;
    case 'webhook':
      return action.url;
    case 'assign':
      return action.userId ?? '';
    default:
      return null;
  }
}

/** A saved rule as the form would hold it, or null when the form cannot say it all. */
export function draftOf(
  rule: Pick<Rule, 'name' | 'trigger' | 'conditions' | 'action'>,
): Draft | null {
  if (rule.conditions.length > 1) return null;
  const [condition] = rule.conditions;
  if (
    condition &&
    (condition.op !== 'is' || !FORM_FIELDS.includes(condition.field as Draft['field']))
  ) {
    return null;
  }
  const text = textOf(rule.action);
  if (text === null) return null;
  return {
    name: rule.name,
    trigger: rule.trigger,
    field: (condition?.field ?? '') as Draft['field'],
    value: condition?.value ?? '',
    action: rule.action.kind,
    text,
  };
}

const ACTION_HINTS: Partial<Record<AutomationAction['kind'], MessageKey>> = {
  set_status: 'rule.hint.status',
  set_priority: 'rule.hint.priority',
  comment: 'rule.hint.comment',
  notify: 'rule.hint.notify',
};

/** What the action's free field asks for, as its placeholder; none for assigning. */
export function actionHint(
  kind: AutomationAction['kind'],
  locale: Locale = 'en',
): string | undefined {
  if (kind === 'webhook') return 'https://…';
  const key = ACTION_HINTS[kind];
  return key ? translate(locale, key) : undefined;
}
