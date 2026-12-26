import { textAt } from './automation-paths.ts';
import {
  type AutomationAction,
  type AutomationBranch,
  type AutomationCondition,
  ISSUE_TRIGGERS,
  type RuleTrigger,
} from './http/automation.ts';

/**
 * Whether an automation rule's conditions hold for an issue (B9). Pure, and
 * shared: the server judges a real change with it, trying a rule judges the
 * last two weeks with it, and the landing page's toy judges its sample
 * issues with it, so the three cannot disagree about what a rule matches.
 * Branches, and what a rule of each trigger may look at and do, are judged
 * here too, for the same reason.
 */

/** What a condition can look at: an issue, a document (by its title) or a webhook's payload. */
export type RuleSubject = {
  title: string;
  status: string;
  priority: string;
  assigneeId: string | null;
  labels: readonly string[];
  /** An incoming webhook's body, for a payload condition. */
  payload?: unknown;
};

/** Longest text a payload condition compares. */
const PAYLOAD_TEXT_MAX = 2000;

function actualOf(condition: AutomationCondition, subject: RuleSubject): string {
  if (condition.field === 'payload') {
    return textAt(subject.payload, condition.path ?? '', PAYLOAD_TEXT_MAX) ?? '';
  }
  if (condition.field === 'assignee') return subject.assigneeId ?? 'nobody';
  if (condition.field === 'label') return '';
  return subject[condition.field];
}

/**
 * Whether every condition holds; none at all hold for every issue. Words
 * compare without regard to case. For a label added, `added` is the labels
 * that were added, and a label condition looks only at those.
 */
export function conditionsHold(
  conditions: readonly AutomationCondition[],
  issue: RuleSubject,
  added: readonly string[] | null,
): boolean {
  return conditions.every((condition) => {
    const { field, op } = condition;
    const wanted = condition.value.toLowerCase();
    if (field === 'label') {
      const present = (added ?? issue.labels).some((name) => name.toLowerCase() === wanted);
      return op === 'is_not' ? !present : present;
    }
    const actual = actualOf(condition, issue).toLowerCase();
    if (op === 'contains') return actual.includes(wanted);
    return op === 'is' ? actual === wanted : actual !== wanted;
  });
}

/** What a rule does, as the runner and trying a rule both read it. */
export type RulePlan = {
  conditions: readonly AutomationCondition[];
  action: AutomationAction;
  moreActions: readonly AutomationAction[];
  branches: readonly AutomationBranch[];
};

/**
 * Which actions run, first match winning: the rule's own when its
 * conditions hold, else the first branch whose conditions hold (one with
 * none is the "otherwise"). Null when nothing matched. `branch` is 0 for
 * the rule's own, 1 for its first branch, and so on.
 */
export function chooseBranch(
  plan: RulePlan,
  subject: RuleSubject,
  added: readonly string[] | null,
): { branch: number; actions: AutomationAction[] } | null {
  if (conditionsHold(plan.conditions, subject, added)) {
    return { branch: 0, actions: [plan.action, ...plan.moreActions] };
  }
  const index = plan.branches.findIndex((b) => conditionsHold(b.conditions, subject, added));
  if (index < 0) return null;
  return { branch: index + 1, actions: [...plan.branches[index]!.actions] };
}

type ActionKind = AutomationAction['kind'];
type Family = 'issue' | 'document' | 'schedule' | 'webhook';

/** Actions that need no issue: they file, post or move on their own. */
const ANYWHERE: readonly ActionKind[] = ['file_issue', 'post_to_channel', 'move_matching'];
const ON_AN_ISSUE: readonly ActionKind[] = [
  'set_status',
  'set_priority',
  'assign',
  'comment',
  'notify',
  'webhook',
];

const ACTIONS: Record<Family, readonly ActionKind[]> = {
  issue: [...ON_AN_ISSUE, ...ANYWHERE],
  document: ANYWHERE,
  schedule: ANYWHERE,
  webhook: [...ANYWHERE, 'comment_by_key'],
};

const FIELDS: Record<Family, readonly AutomationCondition['field'][]> = {
  issue: ['status', 'priority', 'assignee', 'label', 'title'],
  document: ['title'],
  schedule: [],
  webhook: ['payload'],
};

export function familyOf(trigger: RuleTrigger): Family {
  if ((ISSUE_TRIGGERS as readonly string[]).includes(trigger)) return 'issue';
  if (trigger === 'document.changed') return 'document';
  return trigger === 'schedule' ? 'schedule' : 'webhook';
}

/** The actions a rule with this trigger may take, in the order the form offers them. */
export function actionsFor(trigger: RuleTrigger): readonly ActionKind[] {
  return ACTIONS[familyOf(trigger)];
}

/** What a rule with this trigger may look at in its conditions. */
export function conditionFieldsFor(trigger: RuleTrigger): readonly AutomationCondition['field'][] {
  return FIELDS[familyOf(trigger)];
}

/** Why a rule cannot be saved as it is, as a reason code, or null when it can. */
export type RuleProblem =
  | 'action_not_for_trigger'
  | 'condition_not_for_trigger'
  | 'schedule_missing'
  | 'schedule_not_for_trigger'
  | 'branches_unreachable'
  | 'otherwise_not_last'
  | 'webhook_only_first';

export function ruleProblem(
  rule: RulePlan & { trigger: RuleTrigger; schedule: unknown },
): RuleProblem | null {
  const family = familyOf(rule.trigger);
  const actions = [rule.action, ...rule.moreActions, ...rule.branches.flatMap((b) => b.actions)];
  if (actions.some((action) => !ACTIONS[family].includes(action.kind))) {
    return 'action_not_for_trigger';
  }
  // Its address and signing secret are the rule's own, kept with its first action.
  if (actions.slice(1).some((action) => action.kind === 'webhook')) return 'webhook_only_first';
  const conditions = [...rule.conditions, ...rule.branches.flatMap((b) => b.conditions)];
  if (conditions.some((condition) => !FIELDS[family].includes(condition.field))) {
    return 'condition_not_for_trigger';
  }
  if (family === 'schedule' && !rule.schedule) return 'schedule_missing';
  if (family !== 'schedule' && rule.schedule) return 'schedule_not_for_trigger';
  // With no conditions of its own, the rule always runs its own actions.
  if (rule.branches.length > 0 && rule.conditions.length === 0) return 'branches_unreachable';
  const otherwise = rule.branches.findIndex((b) => b.conditions.length === 0);
  if (otherwise >= 0 && otherwise !== rule.branches.length - 1) return 'otherwise_not_last';
  return null;
}
