import type { AutomationAction, AutomationCondition, contracts, ResponseOf } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { en, type MessageKey } from '../../lib/i18n/messages/en.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';

/**
 * Automation rules as the rules page words them (B9): pure, so each
 * sentence is tested without a browser. A rule reads as one sentence:
 * when this happens, if these hold, do that. In the reader's language,
 * English unless told; names and values someone typed stay as written.
 */

export type Rule = ResponseOf<(typeof contracts)['automations.list']>['rules'][number];

const TRIGGER_KEYS: Record<Rule['trigger'], MessageKey> = {
  'issue.created': 'rule.trigger.created',
  'issue.status_changed': 'rule.trigger.statusChanged',
  'issue.label_added': 'rule.trigger.labelAdded',
};

/** The triggers in the order the form offers them. */
export const TRIGGERS = Object.keys(TRIGGER_KEYS) as Rule['trigger'][];

/** What sets a rule off, in words: "an issue is filed". */
export function triggerLabel(trigger: Rule['trigger'], locale: Locale = 'en'): string {
  return translate(locale, TRIGGER_KEYS[trigger]);
}

const FIELD_KEYS: Record<AutomationCondition['field'], MessageKey> = {
  status: 'rule.field.status',
  priority: 'rule.field.priority',
  assignee: 'rule.field.assignee',
  label: 'rule.field.label',
  title: 'rule.field.title',
};

const OP_KEYS: Record<AutomationCondition['op'], MessageKey> = {
  is: 'rule.op.is',
  is_not: 'rule.op.isNot',
  contains: 'rule.op.contains',
};

const words = (value: string) => value.toLowerCase().replace(/_/g, ' ');

/**
 * A stored status or priority in words: "in progress". English writes out
 * the stored name, as it always has; another language takes the name its
 * columns and badges give it, in lower case.
 */
function valueWords(group: 'status' | 'priority', value: string, locale: Locale): string {
  const key = `${group}.${value}`;
  if (locale === 'en' || !Object.hasOwn(en, key)) return words(value);
  return translate(locale, key as MessageKey).toLocaleLowerCase(locale);
}

/** One condition, in words: "priority is urgent". */
function conditionLabel(
  condition: AutomationCondition,
  nameOf: (id: string) => string,
  locale: Locale,
): string {
  const value =
    condition.field === 'assignee'
      ? condition.value === 'nobody'
        ? translate(locale, 'rule.nobody')
        : nameOf(condition.value)
      : condition.field === 'label' || condition.field === 'title'
        ? `“${condition.value}”`
        : valueWords(condition.field, condition.value, locale);
  const field = translate(locale, FIELD_KEYS[condition.field]);
  return `${field} ${translate(locale, OP_KEYS[condition.op])} ${value}`;
}

/** The action, in words: "set the status to done". */
export function actionLabel(
  action: AutomationAction,
  nameOf: (id: string) => string,
  locale: Locale = 'en',
): string {
  const say = (key: MessageKey, vars?: Record<string, string>) => translate(locale, key, vars);
  switch (action.kind) {
    case 'set_status':
      return say('rule.action.setStatus', { status: valueWords('status', action.status, locale) });
    case 'set_priority':
      return say('rule.action.setPriority', {
        priority: valueWords('priority', action.priority, locale),
      });
    case 'assign':
      return action.userId
        ? say('rule.action.assign', { name: nameOf(action.userId) })
        : say('rule.action.unassign');
    case 'comment':
      return say('rule.action.comment');
    case 'notify':
      return say(
        action.who === 'reporter' ? 'rule.action.tellReporter' : 'rule.action.tellAssignee',
      );
    case 'post_to_channel':
      return say('rule.action.post');
    case 'webhook':
      return say('rule.action.webhook', { host: new URL(action.url).host });
  }
}

/** The whole rule as one sentence. */
export function ruleSentence(
  rule: Pick<Rule, 'trigger' | 'conditions' | 'action'>,
  nameOf: (id: string) => string,
  locale: Locale = 'en',
): string {
  const trigger = triggerLabel(rule.trigger, locale);
  const action = actionLabel(rule.action, nameOf, locale);
  if (rule.conditions.length === 0) {
    return translate(locale, 'rule.sentence', { trigger, action });
  }
  const conditions = rule.conditions
    .map((condition) => conditionLabel(condition, nameOf, locale))
    .join(` ${translate(locale, 'rule.and')} `);
  return translate(locale, 'rule.sentenceIf', { trigger, conditions, action });
}

/** A month of what the rule did, in words; null when it has not run. */
export function runsLine(runs: Rule['runs'], locale: Locale = 'en'): string | null {
  const count = (key: Parameters<typeof translatePlural>[1], n: number) =>
    n ? translatePlural(locale, key, n) : null;
  const parts = [
    count('rule.runs.applied', runs.applied),
    count('rule.runs.unmatched', runs.unmatched),
    count('rule.runs.stopped', runs.stopped),
    count('rule.runs.failed', runs.failed),
  ].filter((part) => part !== null);
  return parts.length === 0
    ? null
    : translate(locale, 'rule.runs.line', { parts: parts.join(', ') });
}

export type RulePreview = ResponseOf<(typeof contracts)['automations.preview']>;

/** What trying a rule found, in one or two sentences. */
export function previewLine(preview: RulePreview, locale: Locale = 'en'): string {
  const days = String(preview.days);
  const partial = preview.partial ? ` ${translate(locale, 'rule.preview.partial')}` : '';
  if (preview.seen === 0) return translate(locale, 'rule.preview.nothing', { days });
  const changes = translatePlural(locale, 'rule.preview.changes', preview.seen);
  if (preview.matched === 0) {
    return `${translate(locale, 'rule.preview.none', { days, changes })}${partial}`;
  }
  const times = translatePlural(locale, 'rule.preview.times', preview.matched);
  return `${translate(locale, 'rule.preview.acted', { days, times, changes })}${partial}`;
}

export type RuleRun = ResponseOf<(typeof contracts)['automations.runs']>['runs'][number];

const RUN_KEYS: Record<RuleRun['outcome'], MessageKey> = {
  applied: 'rule.run.applied',
  unmatched: 'rule.run.unmatched',
  own_change: 'rule.run.ownChange',
  stopped: 'rule.run.stopped',
  failed: 'rule.run.failed',
};

/** What one run of a rule came to, in a few words. */
export function runLabel(outcome: RuleRun['outcome'], locale: Locale = 'en'): string {
  return translate(locale, RUN_KEYS[outcome]);
}

/** Runs worth reading first: what it did and what went wrong, before what it passed over. */
export function runsWorthShowing(runs: readonly RuleRun[], showAll: boolean): RuleRun[] {
  return showAll
    ? [...runs]
    : runs.filter((run) => run.outcome !== 'unmatched' && run.outcome !== 'own_change');
}
