import { describe, expect, test } from 'bun:test';
import { labelsNamedIn, relabelRule } from '@robis/shared';

/**
 * Rules name a label by its words, so renaming or merging a label would
 * leave a rule naming one no issue carries. These keep a rule's words in
 * step: wherever it names the label, in its conditions, its branches and
 * a Move matching issues action, whatever the case it was written in.
 */

const bug = (value = 'Bug', op = 'is') => ({ field: 'label', op, value });
const rule = {
  conditions: [bug('bug'), { field: 'priority', op: 'is', value: 'HIGH' }],
  action: {
    kind: 'move_matching',
    projectId: 'p',
    conditions: [bug('BUG', 'is_not')],
    status: 'DONE',
  },
  moreActions: [{ kind: 'set_status', status: 'TODO' }],
  branches: [
    { conditions: [bug()], actions: [{ kind: 'comment', body: 'Bug noted' }] },
    {
      conditions: [],
      actions: [{ kind: 'move_matching', projectId: 'p', conditions: [bug()], status: 'TODO' }],
    },
  ],
};

describe('renaming a label in a rule', () => {
  test('changes every condition naming it, wherever it is, and nothing else', () => {
    const next = relabelRule(rule, 'Bug', 'Defect');
    expect(next).not.toBeNull();
    expect(next?.conditions).toEqual([
      bug('Defect'),
      { field: 'priority', op: 'is', value: 'HIGH' },
    ]);
    expect(next?.action).toMatchObject({ conditions: [bug('Defect', 'is_not')] });
    expect(next?.moreActions).toEqual(rule.moreActions);
    const branches = next?.branches as { conditions: unknown[]; actions: unknown[] }[];
    expect(branches[0]).toEqual({
      conditions: [bug('Defect')],
      actions: [{ kind: 'comment', body: 'Bug noted' }],
    });
    expect(branches[1]?.actions[0]).toMatchObject({ conditions: [bug('Defect')] });
  });

  test('leaves the rule it was given as it was', () => {
    const before = JSON.stringify(rule);
    relabelRule(rule, 'Bug', 'Defect');
    expect(JSON.stringify(rule)).toBe(before);
  });

  test('is nothing to do for a rule that does not name the label', () => {
    expect(relabelRule(rule, 'Infra', 'Platform')).toBeNull();
    // A title containing the word is words, not the label.
    const titled = { ...rule, conditions: [{ field: 'title', op: 'contains', value: 'bug' }] };
    expect(
      relabelRule({ ...titled, action: { kind: 'set_status' }, branches: [] }, 'Bug', 'X'),
    ).toBeNull();
  });

  test('is nothing to do when only the case of the name changes', () => {
    expect(relabelRule(rule, 'Bug', 'BUG')).toBeNull();
  });

  test('copes with a rule stored in an older or broken shape', () => {
    const odd = {
      conditions: null,
      action: null,
      moreActions: 'x',
      branches: [null, { conditions: 5 }],
    };
    expect(relabelRule(odd, 'Bug', 'Defect')).toBeNull();
  });
});

describe('the labels a rule names', () => {
  test('are every one it names anywhere, in lower case, once each', () => {
    expect([...labelsNamedIn(rule)]).toEqual(['bug']);
    const two = { ...rule, branches: [{ conditions: [bug('Infra')], actions: [] }] };
    expect([...labelsNamedIn(two)].sort()).toEqual(['bug', 'infra']);
  });

  test('are none for a rule about other things', () => {
    expect(
      labelsNamedIn({ conditions: [], action: null, moreActions: [], branches: [] }).size,
    ).toBe(0);
  });
});
