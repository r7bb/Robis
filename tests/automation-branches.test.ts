import { describe, expect, test } from 'bun:test';
import {
  type AutomationAction,
  type AutomationBranch,
  actionsFor,
  chooseBranch,
  conditionFieldsFor,
  conditionsHold,
  type RulePlan,
  ruleProblem,
} from '@robis/shared';

/*
 * Branches in an automation rule: its own conditions first, then each
 * branch in order, first match winning; a last branch with no conditions
 * is the "otherwise". And what a rule of each trigger may look at and do.
 */

const issue = {
  title: 'Login is broken',
  status: 'TODO',
  priority: 'URGENT',
  assigneeId: null,
  labels: ['bug'],
};
const urgent: AutomationAction = { kind: 'set_status', status: 'IN_PROGRESS' };
const high: AutomationAction = { kind: 'set_priority', priority: 'HIGH' };
const comment: AutomationAction = { kind: 'comment', body: 'Looked at' };

function plan(fields: Partial<RulePlan>): RulePlan {
  return { conditions: [], action: urgent, moreActions: [], branches: [], ...fields };
}

const ifPriority = (value: string): AutomationBranch['conditions'] => [
  { field: 'priority', op: 'is', value },
];

describe('chooseBranch', () => {
  test('the rule’s own conditions first, with its further actions', () => {
    const chosen = chooseBranch(
      plan({ conditions: ifPriority('urgent'), moreActions: [comment] }),
      issue,
      null,
    );
    expect(chosen).toEqual({ branch: 0, actions: [urgent, comment] });
  });

  test('else the first branch that matches wins, even if a later one would too', () => {
    const rule = plan({
      conditions: ifPriority('low'),
      branches: [
        { conditions: ifPriority('none'), actions: [high] },
        { conditions: [{ field: 'title', op: 'contains', value: 'login' }], actions: [comment] },
        { conditions: ifPriority('urgent'), actions: [high] },
      ],
    });
    expect(chooseBranch(rule, issue, null)).toEqual({ branch: 2, actions: [comment] });
  });

  test('an otherwise runs when nothing before it matched; without one, nothing runs', () => {
    const otherwise = { conditions: [], actions: [comment] };
    const rule = plan({
      conditions: ifPriority('low'),
      branches: [{ conditions: ifPriority('none'), actions: [high] }],
    });
    expect(chooseBranch(rule, issue, null)).toBeNull();
    expect(chooseBranch({ ...rule, branches: [...rule.branches, otherwise] }, issue, null)).toEqual(
      { branch: 2, actions: [comment] },
    );
  });

  test('a payload condition looks at the field its path names', () => {
    const subject = { ...issue, payload: { alert: { level: 'High' } } };
    const condition = {
      field: 'payload' as const,
      op: 'is' as const,
      value: 'high',
      path: 'alert.level',
    };
    expect(conditionsHold([condition], subject, null)).toBe(true);
    expect(conditionsHold([{ ...condition, path: 'alert.missing' }], subject, null)).toBe(false);
    expect(
      conditionsHold([{ ...condition, op: 'is_not', path: 'alert.missing' }], subject, null),
    ).toBe(true);
  });
});

describe('ruleProblem', () => {
  const base = { trigger: 'issue.created' as const, schedule: null, ...plan({}) };
  const fileIt: AutomationAction = {
    kind: 'file_issue',
    projectId: '00000000-0000-4000-8000-000000000001',
    templateId: null,
    title: 'Weekly check',
  };
  const schedule = { every: 'day', time: '09:00', weekday: 1, hours: 1, timeZone: 'UTC' };

  test('a well made rule has none', () => {
    expect(ruleProblem(base)).toBeNull();
    expect(ruleProblem({ ...base, trigger: 'schedule', schedule, action: fileIt })).toBeNull();
  });

  test('a schedule or a webhook cannot change an issue it does not have', () => {
    expect(ruleProblem({ ...base, trigger: 'schedule', schedule })).toBe('action_not_for_trigger');
    expect(ruleProblem({ ...base, trigger: 'webhook.received' })).toBe('action_not_for_trigger');
    expect(actionsFor('webhook.received')).toContain('comment_by_key');
    expect(actionsFor('issue.created')).not.toContain('comment_by_key');
  });

  test('a scheduled rule has a schedule, and only it does', () => {
    expect(ruleProblem({ ...base, trigger: 'schedule', action: fileIt })).toBe('schedule_missing');
    expect(ruleProblem({ ...base, schedule })).toBe('schedule_not_for_trigger');
  });

  test('conditions look only at what the trigger has', () => {
    expect(conditionFieldsFor('schedule')).toEqual([]);
    expect(conditionFieldsFor('document.changed')).toEqual(['title']);
    expect(
      ruleProblem({
        ...base,
        trigger: 'webhook.received',
        action: fileIt,
        conditions: ifPriority('high'),
      }),
    ).toBe('condition_not_for_trigger');
  });

  test('branches need a condition of the rule’s own, and an otherwise comes last', () => {
    const branches = [
      { conditions: [], actions: [comment] },
      { conditions: ifPriority('high'), actions: [high] },
    ];
    expect(ruleProblem({ ...base, branches })).toBe('branches_unreachable');
    expect(ruleProblem({ ...base, conditions: ifPriority('urgent'), branches })).toBe(
      'otherwise_not_last',
    );
    expect(
      ruleProblem({ ...base, conditions: ifPriority('urgent'), branches: [...branches].reverse() }),
    ).toBeNull();
  });

  test('an outgoing webhook is only ever a rule’s first action', () => {
    const out: AutomationAction = { kind: 'webhook', url: 'https://example.com/hook' };
    expect(ruleProblem({ ...base, action: out })).toBeNull();
    expect(ruleProblem({ ...base, moreActions: [out] })).toBe('webhook_only_first');
  });
});
