import {
  AUTOMATION_BRANCH_ACTIONS_MAX,
  AUTOMATION_BRANCHES_MAX,
  AUTOMATION_MORE_ACTIONS_MAX,
  type AutomationAction,
  type AutomationBranch,
  type AutomationCondition,
  actionsFor,
  conditionFieldsFor,
  familyOf,
  type IssuePriority,
  type IssueStatus,
  labelsNamedIn,
  type RuleTrigger,
} from '@robis/shared';
import type { Draft } from './rule-draft.ts';
import type { Rule } from './rule-model.ts';

/**
 * The rule editor's state, and how it turns into a rule and back: pure, so
 * each step is tested without a browser. A rule has one condition of its
 * own, its first action and up to two more, and branches below it, each
 * with one condition (or none, the last "otherwise") and its own actions.
 * A rule saved with more than the editor can show (two conditions on one
 * branch, say) is not offered for changing, so an edit never drops part of
 * it unseen.
 */

export type ActionKind = AutomationAction['kind'];

export type ConditionDraft = {
  /** Empty for none. */
  field: '' | AutomationCondition['field'];
  op: AutomationCondition['op'];
  value: string;
  /** For a payload condition: the field to look at. */
  path: string;
};

/** Every free field any action has; each kind reads its own. */
export type ActionDraft = {
  kind: ActionKind;
  /** The status, priority, person, words, address or title, by kind. */
  text: string;
  who: 'assignee' | 'reporter';
  channelId: string;
  projectId: string;
  templateId: string;
  titlePath: string;
  descriptionPath: string;
  keyPath: string;
  bodyPath: string;
  /** For moving what matches: where to, and what must match. */
  status: IssueStatus;
  match: ConditionDraft;
};

export type BranchDraft = { condition: ConditionDraft; actions: ActionDraft[] };

export type ScheduleDraft = {
  every: 'day' | 'weekday' | 'week' | 'hours';
  time: string;
  weekday: number;
  hours: number;
  timeZone: string;
};

export type Editor = {
  name: string;
  trigger: RuleTrigger;
  condition: ConditionDraft;
  action: ActionDraft;
  more: ActionDraft[];
  branches: BranchDraft[];
  schedule: ScheduleDraft;
};

const NO_CONDITION: ConditionDraft = { field: '', op: 'is', value: '', path: '' };

/** The browser's own zone, else UTC. */
function defaultZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function startSchedule(timeZone: string = defaultZone()): ScheduleDraft {
  return { every: 'weekday', time: '09:00', weekday: 1, hours: 1, timeZone };
}

const FIRST_TEXT: Partial<Record<ActionKind, string>> = {
  set_status: 'IN_PROGRESS',
  set_priority: 'HIGH',
};

/** A fresh action of a kind, its fields blank but for a sensible first status or priority. */
export function blankAction(kind: ActionKind): ActionDraft {
  return {
    kind,
    text: FIRST_TEXT[kind] ?? '',
    who: 'assignee',
    channelId: '',
    projectId: '',
    templateId: '',
    titlePath: '',
    descriptionPath: '',
    keyPath: '',
    bodyPath: '',
    status: 'DONE',
    match: { ...NO_CONDITION, field: 'status', value: 'IN_REVIEW' },
  };
}

/** The condition a draft describes, or none while it lacks a field or a value. */
function conditionsOfDraft(condition: ConditionDraft): AutomationCondition[] {
  if (!condition.field || !condition.value.trim()) return [];
  const { field, op } = condition;
  const value = condition.value.trim();
  if (field !== 'payload') return [{ field, op, value }];
  const path = condition.path.trim();
  return path ? [{ field, op, value, path }] : [];
}

/**
 * A branch's condition: none only for the "otherwise". One half filled in
 * is sent as it is, so it is refused rather than quietly becoming an
 * "otherwise" that runs on everything.
 */
function branchConditionsOf(condition: ConditionDraft): AutomationCondition[] {
  const { field, op } = condition;
  if (!field) return [];
  const value = condition.value.trim();
  return field === 'payload'
    ? [{ field, op, value, path: condition.path.trim() }]
    : [{ field, op, value }];
}

/** The first value worth offering for a field, so a choice starts on something real. */
export function firstValue(field: ConditionDraft['field']): string {
  if (field === 'status') return 'TODO';
  if (field === 'priority') return 'URGENT';
  if (field === 'assignee') return 'nobody';
  return '';
}

const optional = (text: string) => (text.trim() ? text.trim() : undefined);

/** The action an action draft describes. */
export function actionOfDraft(draft: ActionDraft): AutomationAction {
  switch (draft.kind) {
    case 'set_status':
      return { kind: 'set_status', status: (draft.text || 'IN_PROGRESS') as IssueStatus };
    case 'set_priority':
      return { kind: 'set_priority', priority: (draft.text || 'HIGH') as IssuePriority };
    case 'assign':
      return { kind: 'assign', userId: draft.text || null };
    case 'comment':
      return { kind: 'comment', body: draft.text };
    case 'notify':
      return { kind: 'notify', who: draft.who, message: draft.text };
    case 'post_to_channel':
      return { kind: 'post_to_channel', channelId: draft.channelId, body: draft.text };
    case 'webhook':
      return { kind: 'webhook', url: draft.text };
    case 'file_issue': {
      const titlePath = optional(draft.titlePath);
      const descriptionPath = optional(draft.descriptionPath);
      return {
        kind: 'file_issue',
        projectId: draft.projectId,
        templateId: draft.templateId || null,
        title: draft.text.trim(),
        ...(titlePath ? { titlePath } : {}),
        ...(descriptionPath ? { descriptionPath } : {}),
      };
    }
    case 'comment_by_key': {
      const bodyPath = optional(draft.bodyPath);
      return {
        kind: 'comment_by_key',
        keyPath: draft.keyPath.trim(),
        body: draft.text.trim(),
        ...(bodyPath ? { bodyPath } : {}),
      };
    }
    case 'move_matching':
      return {
        kind: 'move_matching',
        projectId: draft.projectId,
        conditions: conditionsOfDraft(draft.match),
        status: draft.status,
      };
  }
}

/** A saved condition list as the editor holds it, or null when it has more than one. */
function conditionDraftOf(conditions: readonly AutomationCondition[]): ConditionDraft | null {
  if (conditions.length > 1) return null;
  const [only] = conditions;
  if (!only) return { ...NO_CONDITION };
  return { field: only.field, op: only.op, value: only.value, path: only.path ?? '' };
}

/** A saved action as the editor holds it, or null when the editor cannot show it all. */
export function actionDraftOf(action: AutomationAction): ActionDraft | null {
  const blank = blankAction(action.kind);
  switch (action.kind) {
    case 'set_status':
      return { ...blank, text: action.status };
    case 'set_priority':
      return { ...blank, text: action.priority };
    case 'assign':
      return { ...blank, text: action.userId ?? '' };
    case 'comment':
      return { ...blank, text: action.body };
    case 'notify':
      return { ...blank, who: action.who, text: action.message };
    case 'post_to_channel':
      return { ...blank, channelId: action.channelId, text: action.body };
    case 'webhook':
      // Its signing secret stays the server's.
      return { ...blank, text: action.url };
    case 'file_issue':
      return {
        ...blank,
        projectId: action.projectId,
        templateId: action.templateId ?? '',
        text: action.title,
        titlePath: action.titlePath ?? '',
        descriptionPath: action.descriptionPath ?? '',
      };
    case 'comment_by_key':
      return {
        ...blank,
        keyPath: action.keyPath,
        bodyPath: action.bodyPath ?? '',
        text: action.body,
      };
    case 'move_matching': {
      const match = conditionDraftOf(action.conditions);
      return match ? { ...blank, projectId: action.projectId, status: action.status, match } : null;
    }
  }
}

function allOrNothing<T, U>(items: readonly T[], each: (item: T) => U | null): U[] | null {
  const out: U[] = [];
  for (const item of items) {
    const made = each(item);
    if (made === null) return null;
    out.push(made);
  }
  return out;
}

/** A saved rule as the editor would hold it, or null when it cannot show it all. */
export function editorOf(
  rule: Pick<
    Rule,
    'name' | 'trigger' | 'conditions' | 'action' | 'moreActions' | 'branches' | 'schedule'
  >,
): Editor | null {
  const condition = conditionDraftOf(rule.conditions);
  const action = actionDraftOf(rule.action);
  const more = allOrNothing(rule.moreActions, actionDraftOf);
  const branches = allOrNothing(rule.branches, (branch): BranchDraft | null => {
    const branchCondition = conditionDraftOf(branch.conditions);
    const actions = allOrNothing(branch.actions, actionDraftOf);
    return branchCondition && actions ? { condition: branchCondition, actions } : null;
  });
  if (!condition || !action || !more || !branches) return null;
  return {
    name: rule.name,
    trigger: rule.trigger,
    condition,
    action,
    more,
    branches,
    schedule: rule.schedule ? { ...rule.schedule } : startSchedule(),
  };
}

/** The simple form's draft (the landing's toy, a carried rule) as an editor. */
export function editorFromDraft(draft: Draft): Editor {
  const action: ActionDraft = {
    ...blankAction(draft.action),
    text: draft.text,
    ...(draft.action === 'notify' ? { who: 'assignee' as const } : {}),
  };
  return {
    name: draft.name,
    trigger: draft.trigger,
    condition: { ...NO_CONDITION, field: draft.field, value: draft.value },
    action,
    more: [],
    branches: [],
    schedule: startSchedule(),
  };
}

/** Whether branches can run: only once the rule's own condition can fail. */
export function branchesAllowed(editor: Editor): boolean {
  return familyOf(editor.trigger) !== 'schedule' && conditionsOfDraft(editor.condition).length > 0;
}

/** The rule as the API takes it, new or changed. */
export function ruleBodyOf(editor: Editor) {
  const conditions = conditionsOfDraft(editor.condition);
  const branches: AutomationBranch[] = branchesAllowed(editor)
    ? editor.branches.map((branch) => ({
        conditions: branchConditionsOf(branch.condition),
        actions: branch.actions.map(actionOfDraft),
      }))
    : [];
  return {
    name: editor.name,
    trigger: editor.trigger,
    conditions,
    action: actionOfDraft(editor.action),
    moreActions: editor.more.map(actionOfDraft),
    branches,
    schedule: editor.trigger === 'schedule' ? { ...editor.schedule } : null,
  };
}

/** The actions trying a rule names by `branch`: 0 the rule's own, then each branch's. */
export function actionsOfBranch(
  body: Pick<ReturnType<typeof ruleBodyOf>, 'action' | 'moreActions' | 'branches'>,
  branch: number | null,
): AutomationAction[] {
  if (branch === null) return [];
  if (branch === 0) return [body.action, ...body.moreActions];
  return [...(body.branches[branch - 1]?.actions ?? [])];
}

/** Actions a trigger allows, the outgoing webhook only as a rule's first. */
export function actionKindsFor(trigger: RuleTrigger, first: boolean): ActionKind[] {
  return actionsFor(trigger).filter((kind) => first || kind !== 'webhook');
}

function fitAction(action: ActionDraft, kinds: readonly ActionKind[]): ActionDraft {
  return kinds.includes(action.kind) ? action : blankAction(kinds[0]!);
}

function fitCondition(condition: ConditionDraft, trigger: RuleTrigger): ConditionDraft {
  return condition.field === '' || conditionFieldsFor(trigger).includes(condition.field)
    ? condition
    : { ...NO_CONDITION };
}

/**
 * The editor with another trigger: actions and conditions that trigger
 * cannot have are started afresh, and branches go when it cannot branch.
 */
export function withTrigger(editor: Editor, trigger: RuleTrigger): Editor {
  const first = actionKindsFor(trigger, true);
  const rest = actionKindsFor(trigger, false);
  const sameFamily = familyOf(trigger) === familyOf(editor.trigger);
  const next: Editor = {
    ...editor,
    trigger,
    condition: fitCondition(editor.condition, trigger),
    action: fitAction(editor.action, first),
    more: editor.more.filter((action) => rest.includes(action.kind)),
    branches: sameFamily
      ? editor.branches.map((branch) => ({
          condition: fitCondition(branch.condition, trigger),
          actions: branch.actions.map((action) => fitAction(action, rest)),
        }))
      : [],
  };
  return next;
}

/** Whether another action fits beside the rule's first. */
export const canAddMore = (editor: Editor) => editor.more.length < AUTOMATION_MORE_ACTIONS_MAX;

/** Whether another branch fits: at most four, and none after an "otherwise". */
export function canAddBranch(editor: Editor): boolean {
  const last = editor.branches.at(-1);
  return (
    branchesAllowed(editor) &&
    editor.branches.length < AUTOMATION_BRANCHES_MAX &&
    last?.condition.field !== ''
  );
}

export const canAddBranchAction = (branch: BranchDraft) =>
  branch.actions.length < AUTOMATION_BRANCH_ACTIONS_MAX;

/** A new branch: an "otherwise, if" with the trigger's first field, or the last "otherwise". */
export function newBranch(trigger: RuleTrigger, otherwise: boolean): BranchDraft {
  const field = otherwise ? '' : (conditionFieldsFor(trigger)[0] ?? '');
  return {
    condition: { ...NO_CONDITION, field, value: firstValue(field) },
    actions: [blankAction(actionKindsFor(trigger, false)[0]!)],
  };
}

/** The list with one item replaced, as a new list. */
export function replaced<T>(items: readonly T[], index: number, item: T): T[] {
  return items.map((each, at) => (at === index ? item : each));
}

/** The list without one item, as a new list. */
export function without<T>(items: readonly T[], index: number): T[] {
  return items.filter((_, at) => at !== index);
}

/**
 * True when a label condition names a label the workspace does not have,
 * so the rule would match nothing until one is made. Rules match label
 * names without minding case; while the labels load (null) nothing is said.
 */
export function namesNoLabel(value: string, labels: readonly string[] | null): boolean {
  const name = value.trim().toLowerCase();
  if (labels === null || name === '') return false;
  return !labels.some((label) => label.toLowerCase() === name);
}

/**
 * The labels a saved rule names that the workspace does not have, in lower
 * case as rules match them: such a condition can never hold. Empty while
 * the labels load (null).
 */
export function missingLabels(
  rule: Pick<Rule, 'conditions' | 'action' | 'moreActions' | 'branches'>,
  labels: readonly string[] | null,
): string[] {
  if (labels === null) return [];
  return [...labelsNamedIn(rule)].filter((name) => namesNoLabel(name, labels)).sort();
}

/** The longest name a rule may have. */
export const RULE_NAME_MAX = 80;

/**
 * A saved rule's editor as the start of a new rule, under a new name cut to
 * fit: a copy to change, with nothing shared with the rule it came from (a
 * webhook's signing secret and an incoming address stay the server's).
 */
export function asCopy(editor: Editor, name: string): Editor {
  return { ...editor, name: name.slice(0, RULE_NAME_MAX).trim() };
}
