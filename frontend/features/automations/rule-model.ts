import type {
  AutomationAction,
  AutomationBranch,
  AutomationCondition,
  contracts,
  ResponseOf,
} from '@robis/shared';
import { dateFormat } from '../../lib/i18n/format.ts';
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
  'issue.customer_request_added': 'rule.trigger.customerRequest',
  'document.changed': 'rule.trigger.document',
  schedule: 'rule.trigger.schedule',
  'webhook.received': 'rule.trigger.webhook',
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
  payload: 'rule.field.payload',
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
      : condition.field === 'label' || condition.field === 'title' || condition.field === 'payload'
        ? `“${condition.value}”`
        : valueWords(condition.field, condition.value, locale);
  const field = translate(locale, FIELD_KEYS[condition.field], { path: condition.path ?? '' });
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
    case 'file_issue':
      return say('rule.action.fileIssue');
    case 'comment_by_key':
      return say('rule.action.commentByKey');
    case 'move_matching':
      return say('rule.action.moveMatching', {
        status: valueWords('status', action.status, locale),
      });
  }
}

/** Several actions, in words: "file an issue on a board and post in a channel". */
function actionsLabel(
  actions: readonly AutomationAction[],
  nameOf: (id: string) => string,
  locale: Locale,
): string {
  return actions
    .map((action) => actionLabel(action, nameOf, locale))
    .join(` ${translate(locale, 'rule.and')} `);
}

function conditionsLabel(
  conditions: readonly AutomationCondition[],
  nameOf: (id: string) => string,
  locale: Locale,
): string {
  return conditions
    .map((condition) => conditionLabel(condition, nameOf, locale))
    .join(` ${translate(locale, 'rule.and')} `);
}

/** A schedule as a rule is set, without its zone. */
export type ScheduleWords = {
  every: 'day' | 'weekday' | 'week' | 'hours';
  time: string;
  weekday: number;
  hours: number;
  timeZone: string;
};

/** A weekday's name in the reader's language, 0 for Sunday. */
export function weekdayName(weekday: number, locale: Locale = 'en'): string {
  // 1 January 2023 was a Sunday.
  return new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2023, 0, 1 + weekday)),
  );
}

/** When a scheduled rule runs, in words: "Every weekday at 09:00 (Europe/London)". */
export function scheduleLabel(schedule: ScheduleWords, locale: Locale = 'en'): string {
  const zone = ` (${schedule.timeZone})`;
  switch (schedule.every) {
    case 'hours':
      return `${translatePlural(locale, 'rule.schedule.hours', schedule.hours)}${zone}`;
    case 'week':
      return `${translate(locale, 'rule.schedule.week', {
        weekday: weekdayName(schedule.weekday, locale),
        time: schedule.time,
      })}${zone}`;
    case 'weekday':
      return `${translate(locale, 'rule.schedule.weekday', { time: schedule.time })}${zone}`;
    default:
      return `${translate(locale, 'rule.schedule.day', { time: schedule.time })}${zone}`;
  }
}

/** What `ruleSentence` reads; a rule from before branches has none of the extras. */
export type SentenceRule = Pick<Rule, 'trigger' | 'conditions' | 'action'> & {
  moreActions?: readonly AutomationAction[];
  branches?: readonly AutomationBranch[];
  schedule?: ScheduleWords | null;
};

/** The rule's own part: when, if, then. */
function headSentence(rule: SentenceRule, nameOf: (id: string) => string, locale: Locale) {
  const action = actionsLabel([rule.action, ...(rule.moreActions ?? [])], nameOf, locale);
  if (rule.trigger === 'schedule' && rule.schedule) {
    return translate(locale, 'rule.sentenceSchedule', {
      schedule: scheduleLabel(rule.schedule, locale),
      action,
    });
  }
  const trigger = triggerLabel(rule.trigger, locale);
  if (rule.conditions.length === 0) {
    return translate(locale, 'rule.sentence', { trigger, action });
  }
  const conditions = conditionsLabel(rule.conditions, nameOf, locale);
  return translate(locale, 'rule.sentenceIf', { trigger, conditions, action });
}

/** The whole rule as one sentence, then a sentence for each branch. */
export function ruleSentence(
  rule: SentenceRule,
  nameOf: (id: string) => string,
  locale: Locale = 'en',
): string {
  const branches = (rule.branches ?? []).map((branch) => {
    const actions = actionsLabel(branch.actions, nameOf, locale);
    return branch.conditions.length === 0
      ? translate(locale, 'rule.otherwise', { action: actions })
      : translate(locale, 'rule.otherwiseIf', {
          conditions: conditionsLabel(branch.conditions, nameOf, locale),
          action: actions,
        });
  });
  return [headSentence(rule, nameOf, locale), ...branches].join(' ');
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
export function previewLine(
  preview: Pick<RulePreview, 'days' | 'seen' | 'matched' | 'partial'>,
  locale: Locale = 'en',
): string {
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

/**
 * Which actions a run took, when it was not the rule's own: "Branch 2", or
 * "Otherwise" for a last branch with no conditions. Null for the rule's own.
 */
export function branchHint(
  branch: number | null,
  branches: readonly AutomationBranch[],
  locale: Locale = 'en',
): string | null {
  if (branch === null || branch === 0) return null;
  const chosen = branches[branch - 1];
  if (chosen && chosen.conditions.length === 0) return translate(locale, 'ruleRuns.otherwise');
  return translate(locale, 'ruleRuns.branch', { n: String(branch) });
}

/** What a run with no issue to show was about. */
export function runSubject(
  run: Pick<RuleRun, 'source' | 'issue'>,
  trigger: Rule['trigger'],
  locale: Locale = 'en',
): string | null {
  if (run.issue) return null;
  if (run.source === 'schedule') return translate(locale, 'ruleRuns.onSchedule');
  if (run.source === 'webhook') return translate(locale, 'ruleRuns.fromWebhook');
  if (trigger === 'document.changed') return translate(locale, 'ruleRuns.aDocument');
  return translate(locale, 'ruleRuns.removedIssue');
}

/** Runs worth reading first: what it did and what went wrong, before what it passed over. */
export function runsWorthShowing(runs: readonly RuleRun[], showAll: boolean): RuleRun[] {
  return showAll
    ? [...runs]
    : runs.filter((run) => run.outcome !== 'unmatched' && run.outcome !== 'own_change');
}

export type PreviewStep = RulePreview['steps'][number];

/** Which actions trying a sample or the next run would take, in words. */
export function branchRunLine(branch: number | null, locale: Locale = 'en'): string {
  if (branch === null) return translate(locale, 'tryRule.nothingRuns');
  if (branch === 0) return translate(locale, 'tryRule.ownActions');
  return translate(locale, 'tryRule.branchRuns', { n: String(branch) });
}

/**
 * What one action would do, tried. `action` is the action the step is
 * for, when known, to say the others in the rule's own words.
 */
export function stepLine(
  step: PreviewStep,
  action: AutomationAction | undefined,
  nameOf: (id: string) => string,
  locale: Locale = 'en',
): string {
  const say = (key: MessageKey, vars?: Record<string, string>) => translate(locale, key, vars);
  switch (step.kind) {
    case 'file_issue':
      return step.ok && step.text
        ? say('tryRule.step.file', { title: step.text })
        : say('tryRule.step.noTitle');
    case 'comment_by_key':
      return step.ok && step.text
        ? say('tryRule.step.comment', { key: step.text })
        : say('tryRule.step.noIssue');
    case 'move_matching':
      return translatePlural(locale, 'tryRule.step.move', step.count ?? 0);
    case 'post_to_channel':
      return step.ok && step.text
        ? say('tryRule.step.post', { room: step.text })
        : say('tryRule.step.noRoom');
    default:
      if (!step.ok) return say('tryRule.step.fails');
      return action
        ? say('tryRule.step.would', { action: actionLabel(action, nameOf, locale) })
        : say('tryRule.step.fine');
  }
}

/**
 * A scheduled run's moment on the rule's own clock, in the reader's
 * format: "Mon 28 Dec, 09:00". A zone the browser does not know reads in UTC.
 */
export function nextRunLine(at: string | Date, timeZone: string): string {
  const options = {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  } as const;
  try {
    return dateFormat({ ...options, timeZone }).format(new Date(at));
  } catch {
    return dateFormat({ ...options, timeZone: 'UTC' }).format(new Date(at));
  }
}

/** A line to try an incoming webhook from a terminal. */
export function hookCurl(url: string): string {
  return `curl -X POST '${url}' -H 'content-type: application/json' -d '{"title":"Printer on fire"}'`;
}
