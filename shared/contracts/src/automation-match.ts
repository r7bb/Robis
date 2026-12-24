import type { AutomationCondition } from './http/automation.ts';

/**
 * Whether an automation rule's conditions hold for an issue (B9). Pure, and
 * shared: the server judges a real change with it, trying a rule judges the
 * last two weeks with it, and the landing page's toy judges its sample
 * issues with it, so the three cannot disagree about what a rule matches.
 */

/** What a condition can look at on an issue. */
export type RuleSubject = {
  title: string;
  status: string;
  priority: string;
  assigneeId: string | null;
  labels: readonly string[];
};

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
  return conditions.every(({ field, op, value }) => {
    const wanted = value.toLowerCase();
    if (field === 'label') {
      const present = (added ?? issue.labels).some((name) => name.toLowerCase() === wanted);
      return op === 'is_not' ? !present : present;
    }
    const actual = (
      field === 'assignee' ? (issue.assigneeId ?? 'nobody') : issue[field]
    ).toLowerCase();
    if (op === 'contains') return actual.includes(wanted);
    return op === 'is' ? actual === wanted : actual !== wanted;
  });
}
