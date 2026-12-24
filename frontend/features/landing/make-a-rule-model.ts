import {
  type AutomationAction,
  type AutomationCondition,
  conditionsHold,
  type IssuePriority,
  type IssueStatus,
} from '@robis/shared';
import { actionOf, conditionsOf, type Draft } from '../automations/rule-draft.ts';
import { ruleSentence } from '../automations/rule-model.ts';

/**
 * The landing's "make a rule" toy, without the page: a few sample issues,
 * the choices offered, and what a rule does to them.
 *
 * Nothing here is a copy of the real feature. The toy fills in the same
 * draft the rules page's form does (`rule-draft.ts`), words it with the
 * same sentence (`rule-model.ts`), and judges each issue with the same
 * `conditionsHold` the server runs. Only applying the action is the toy's
 * own, since the real one writes to the database; it changes the same
 * field the real action would. It offers a subset of what the form offers:
 * the conditions and actions that show on a card.
 */

type ToyField = '' | 'priority' | 'label';
type ToyActionKind = 'set_status' | 'set_priority' | 'assign' | 'comment';

export type ToyIssue = {
  id: string;
  key: string;
  title: string;
  status: IssueStatus;
  priority: IssuePriority;
  assigneeId: string | null;
  labels: readonly string[];
  /** A comment the rule left, if it left one. */
  comment: string | null;
};

type ToyRule = {
  trigger: 'issue.created';
  conditions: AutomationCondition[];
  action: AutomationAction;
};

export type ToyOutcome = {
  key: string;
  /** Whether every condition held, so the rule acted. */
  acted: boolean;
  /** Whether acting changed the issue: setting what it already was does not. */
  changed: boolean;
  line: string;
};

export type ToyRun = { issues: ToyIssue[]; outcomes: ToyOutcome[] };

/** Sample people; their ids are well formed, so a rule assigning one is one the API takes. */
const MIA = '6d1f0c2a-3b4e-4c5d-8e6f-7a8b9c0d1e2f';
const THEO = '2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c6d';
const ANA = '9e8d7c6b-5a4f-4e3d-a2c1-b0a9f8e7d6c5';

export const TOY_PEOPLE = [
  { id: MIA, name: 'Mia' },
  { id: THEO, name: 'Theo' },
  { id: ANA, name: 'Ana' },
] as const;

const nameOf = (id: string) => TOY_PEOPLE.find((person) => person.id === id)?.name ?? 'someone';

export const STATUS_NAMES: Record<IssueStatus, string> = {
  TODO: 'To do',
  IN_PROGRESS: 'In progress',
  IN_REVIEW: 'In review',
  DONE: 'Done',
  CANCELED: 'Cancelled',
};

export const PRIORITY_NAMES: Record<IssuePriority, string> = {
  URGENT: 'Urgent',
  HIGH: 'High',
  MEDIUM: 'Medium',
  LOW: 'Low',
  NONE: 'No priority',
};

/** The columns the toy's board shows, in order. Every sample is filed into the first. */
export const TOY_COLUMNS: readonly IssueStatus[] = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'];

/** The sample issues, as filed: all in To do, a mix of priorities and labels. */
export const TOY_ISSUES: readonly ToyIssue[] = [
  {
    id: 'a',
    key: 'APP-41',
    title: 'Checkout button does nothing on Safari',
    status: 'TODO',
    priority: 'URGENT',
    assigneeId: null,
    labels: ['bug'],
    comment: null,
  },
  {
    id: 'b',
    key: 'APP-42',
    title: 'Tidy the empty state on Inbox',
    status: 'TODO',
    priority: 'LOW',
    assigneeId: ANA,
    labels: ['design'],
    comment: null,
  },
  {
    id: 'c',
    key: 'APP-43',
    title: 'A customer cannot export their invoices',
    status: 'TODO',
    priority: 'HIGH',
    assigneeId: null,
    labels: ['bug', 'customer'],
    comment: null,
  },
  {
    id: 'd',
    key: 'APP-44',
    title: 'Draft the release notes for 2.4',
    status: 'TODO',
    priority: 'MEDIUM',
    assigneeId: THEO,
    labels: [],
    comment: null,
  },
  {
    id: 'e',
    key: 'APP-45',
    title: 'Search skips issues filed in the last hour',
    status: 'TODO',
    priority: 'URGENT',
    assigneeId: null,
    labels: ['customer'],
    comment: null,
  },
];

type Choice<T extends string> = { value: T; label: string };

/** The "and its" choices, worded as the rules page's form words them. */
export const TOY_FIELDS: readonly Choice<ToyField>[] = [
  { value: '', label: '(no condition)' },
  { value: 'priority', label: 'priority is' },
  { value: 'label', label: 'label is' },
];

const PRIORITY_ORDER: readonly IssuePriority[] = ['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'NONE'];

const priorityChoices = PRIORITY_ORDER.map((value) => ({ value, label: PRIORITY_NAMES[value] }));

export const FIELD_VALUES: Record<Exclude<ToyField, ''>, readonly Choice<string>[]> = {
  priority: priorityChoices,
  label: ['bug', 'customer', 'design'].map((value) => ({ value, label: value })),
};

/** The "then" choices, worded as the form words them. */
export const TOY_ACTIONS: readonly Choice<ToyActionKind>[] = [
  { value: 'set_status', label: 'set the status' },
  { value: 'set_priority', label: 'set the priority' },
  { value: 'assign', label: 'assign it' },
  { value: 'comment', label: 'comment on it' },
];

/** What each action can be set to; a comment's words are typed instead. */
export const ACTION_VALUES: Record<Exclude<ToyActionKind, 'comment'>, readonly Choice<string>[]> = {
  set_status: TOY_COLUMNS.slice(1).map((value) => ({ value, label: STATUS_NAMES[value] })),
  set_priority: priorityChoices,
  assign: TOY_PEOPLE.map(({ id, name }) => ({ value: id, label: name })),
};

export const TOY_COMMENT = 'Picked up by the automation. Looking at it today.';
export const TOY_COMMENT_MAX = 120;

/** The first value of a field, for when the field changes and the old value no longer fits. */
export function firstValueOf(field: ToyField): string {
  return field === '' ? '' : (FIELD_VALUES[field][0]?.value ?? '');
}

/** The first value of an action, as above. */
export function firstTextOf(action: ToyActionKind): string {
  return action === 'comment' ? TOY_COMMENT : (ACTION_VALUES[action][0]?.value ?? '');
}

/**
 * The rules page's draft for the toy's choices, with the action's first
 * value (or the stock comment) unless `text` says otherwise.
 */
export function draftFor(choice: {
  field: ToyField;
  value: string;
  action: ToyActionKind;
  text?: string;
}): Draft {
  return {
    name: '',
    trigger: 'issue.created',
    field: choice.field,
    value: choice.field === '' ? '' : choice.value,
    action: choice.action,
    text: choice.text ?? firstTextOf(choice.action),
  };
}

/** The rule as the API would take it: always on new issues, since the toy files issues. */
export function toyRule(draft: Draft): ToyRule {
  return { trigger: 'issue.created', conditions: conditionsOf(draft), action: actionOf(draft) };
}

/** The rule in one sentence, as the rules page says it. */
export function toySentence(draft: Draft): string {
  return ruleSentence(toyRule(draft), nameOf);
}

const lower = (text: string) => text.toLowerCase();

/** Why the rule's condition did not hold for this issue. */
function whyNot(conditions: readonly AutomationCondition[], issue: ToyIssue): string {
  const [condition] = conditions;
  if (condition?.field === 'label') return `it has no “${condition.value}” label`;
  if (condition?.field === 'priority') {
    const wanted =
      PRIORITY_NAMES[condition.value.toUpperCase() as IssuePriority] ?? condition.value;
    return `its priority is ${lower(PRIORITY_NAMES[issue.priority])}, not ${lower(wanted)}`;
  }
  return 'the condition did not hold';
}

/** The issue after the action, and the line saying so. */
function apply(action: AutomationAction, issue: ToyIssue): { issue: ToyIssue; line: string } {
  switch (action.kind) {
    case 'set_status':
      return issue.status === action.status
        ? {
            issue,
            line: `${issue.key} was already ${lower(STATUS_NAMES[action.status])}, so nothing changed.`,
          }
        : {
            issue: { ...issue, status: action.status },
            line: `Moved ${issue.key} to ${STATUS_NAMES[action.status]}.`,
          };
    case 'set_priority':
      return issue.priority === action.priority
        ? {
            issue,
            line: `${issue.key} was already ${lower(PRIORITY_NAMES[action.priority])}, so nothing changed.`,
          }
        : {
            issue: { ...issue, priority: action.priority },
            line: `Set ${issue.key} to ${lower(PRIORITY_NAMES[action.priority])} priority.`,
          };
    case 'assign':
      return issue.assigneeId === action.userId
        ? {
            issue,
            line: `${issue.key} was already ${nameOf(action.userId ?? '')}'s, so nothing changed.`,
          }
        : {
            issue: { ...issue, assigneeId: action.userId },
            line: `Assigned ${issue.key} to ${nameOf(action.userId ?? '')}.`,
          };
    case 'comment':
      return {
        issue: { ...issue, comment: action.body },
        line: `Commented on ${issue.key}: “${action.body}”`,
      };
    default:
      return { issue, line: `${issue.key} matched.` };
  }
}

/**
 * The rule's turn at each sample issue, as it would be filed: where every
 * condition holds the action is applied, and every other issue is left as
 * it was. Returns new issues; the ones given are not changed.
 */
export function runToyRule(rule: ToyRule, issues: readonly ToyIssue[]): ToyRun {
  const results = issues.map((issue) => {
    if (!conditionsHold(rule.conditions, issue, null)) {
      return {
        issue,
        outcome: {
          key: issue.key,
          acted: false,
          changed: false,
          line: `Left ${issue.key} alone: ${whyNot(rule.conditions, issue)}.`,
        },
      };
    }
    const done = apply(rule.action, issue);
    return {
      issue: done.issue,
      outcome: { key: issue.key, acted: true, changed: done.issue !== issue, line: done.line },
    };
  });
  return {
    issues: results.map((result) => result.issue),
    outcomes: results.map((result) => result.outcome),
  };
}

/** What the run came to, in one sentence, for the page and for a screen reader. */
export function toySummary(run: ToyRun): string {
  const total = run.outcomes.length;
  const acted = run.outcomes.filter((outcome) => outcome.acted).length;
  if (acted === 0) return `The rule matched none of the ${total} issues, so nothing changed.`;
  if (acted === total) return `The rule acted on all ${total} issues.`;
  return `The rule acted on ${acted} of the ${total} issues and left the rest alone.`;
}
