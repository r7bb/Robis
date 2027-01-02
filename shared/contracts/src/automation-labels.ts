/**
 * Automation rules name a label by its words (a label condition's value),
 * not its id, so a rule written for "Bug" still reads as written. Renaming
 * or merging a label keeps the rules in step with these. The rule is read
 * as stored, which is JSON, so anything not shaped as expected is left as
 * it is. No database here.
 */

/** A rule's parts that can name a label, as stored. */
export type StoredRuleParts = {
  conditions: unknown;
  action: unknown;
  moreActions: unknown;
  branches: unknown;
};

type Item = Record<string, unknown>;

const isItem = (value: unknown): value is Item => typeof value === 'object' && value !== null;
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const isLabelCondition = (value: unknown): value is Item & { value: string } =>
  isItem(value) && value.field === 'label' && typeof value.value === 'string';

/** Every list of conditions in the rule, wherever it is. */
function conditionLists(rule: StoredRuleParts): unknown[][] {
  const lists: unknown[][] = [];
  const fromAction = (action: unknown) => {
    if (isItem(action) && action.kind === 'move_matching' && Array.isArray(action.conditions)) {
      lists.push(action.conditions);
    }
  };
  if (Array.isArray(rule.conditions)) lists.push(rule.conditions);
  fromAction(rule.action);
  if (Array.isArray(rule.moreActions)) rule.moreActions.forEach(fromAction);
  if (Array.isArray(rule.branches)) {
    for (const branch of rule.branches) {
      if (!isItem(branch)) continue;
      if (Array.isArray(branch.conditions)) lists.push(branch.conditions);
      if (Array.isArray(branch.actions)) branch.actions.forEach(fromAction);
    }
  }
  return lists;
}

/** The labels a rule names anywhere, in lower case. */
export function labelsNamedIn(rule: StoredRuleParts): Set<string> {
  const names = new Set<string>();
  for (const list of conditionLists(rule)) {
    for (const condition of list) {
      if (isLabelCondition(condition)) names.add(condition.value.toLowerCase());
    }
  }
  return names;
}

/**
 * The rule with every condition naming `from` (in any case) naming `to`
 * instead, as a new object; null when it names no such label, or only the
 * case changes, so there is nothing to write.
 */
export function relabelRule(
  rule: StoredRuleParts,
  from: string,
  to: string,
): StoredRuleParts | null {
  if (same(from, to) || !labelsNamedIn(rule).has(from.toLowerCase())) return null;
  const conditions = (list: unknown) =>
    Array.isArray(list)
      ? list.map((c) => (isLabelCondition(c) && same(c.value, from) ? { ...c, value: to } : c))
      : list;
  const action = (a: unknown) =>
    isItem(a) && a.kind === 'move_matching' ? { ...a, conditions: conditions(a.conditions) } : a;
  const actions = (list: unknown) => (Array.isArray(list) ? list.map(action) : list);
  return {
    conditions: conditions(rule.conditions),
    action: action(rule.action),
    moreActions: actions(rule.moreActions),
    branches: Array.isArray(rule.branches)
      ? rule.branches.map((b) =>
          isItem(b)
            ? { ...b, conditions: conditions(b.conditions), actions: actions(b.actions) }
            : b,
        )
      : rule.branches,
  };
}
