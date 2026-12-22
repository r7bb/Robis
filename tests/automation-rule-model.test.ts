import { describe, expect, test } from 'bun:test';
import {
  actionLabel,
  previewLine,
  type RuleRun,
  ruleSentence,
  runsLine,
  runsWorthShowing,
} from '@robis/web/features/automations/rule-model.ts';

/** What the rules page says (B9): each rule as one sentence, and a month of its runs. */

const nameOf = (id: string) => (id === 'u1' ? 'Ada' : 'someone');

describe('a rule in words', () => {
  test('when, if, then', () => {
    expect(
      ruleSentence(
        {
          trigger: 'issue.created',
          conditions: [{ field: 'priority', op: 'is', value: 'URGENT' }],
          action: { kind: 'assign', userId: 'u1' },
        },
        nameOf,
      ),
    ).toBe('When an issue is filed and its priority is urgent, assign it to Ada.');
    expect(
      ruleSentence(
        {
          trigger: 'issue.label_added',
          conditions: [{ field: 'label', op: 'is', value: 'bug' }],
          action: { kind: 'set_status', status: 'IN_PROGRESS' },
        },
        nameOf,
      ),
    ).toBe(
      'When a label is added to an issue and its label is “bug”, set the status to in progress.',
    );
  });

  test('every action has words, a webhook naming only its host', () => {
    expect(actionLabel({ kind: 'webhook', url: 'https://hooks.example.com/a/b?c=1' }, nameOf)).toBe(
      'send a webhook to hooks.example.com',
    );
    expect(actionLabel({ kind: 'notify', who: 'reporter', message: 'x' }, nameOf)).toBe(
      'tell its reporter',
    );
    expect(actionLabel({ kind: 'assign', userId: null }, nameOf)).toBe('leave it unassigned');
  });

  test('a month of runs, or nothing when it has not run', () => {
    expect(runsLine({ applied: 3, unmatched: 1, stopped: 0, failed: 0 })).toBe(
      'Last 30 days: acted 3 times, 1 not matched.',
    );
    expect(runsLine({ applied: 0, unmatched: 0, stopped: 0, failed: 0 })).toBeNull();
  });
});

describe('trying a rule, in words', () => {
  const base = { days: 14, seen: 0, matched: 0, issues: [], partial: false };
  test('nothing to try it on', () => {
    expect(previewLine(base)).toBe(
      'In the last 14 days nothing of this kind happened, so there was nothing to try it on.',
    );
  });
  test('changes, none matched', () => {
    expect(previewLine({ ...base, seen: 1 })).toBe(
      'In the last 14 days, 1 change of this kind, and this rule would have acted on none of them.',
    );
  });
  test('how often it would have acted, and when not everything was looked at', () => {
    expect(previewLine({ ...base, seen: 9, matched: 1 })).toBe(
      'In the last 14 days, this rule would have acted 1 time, out of 9 changes of this kind.',
    );
    expect(previewLine({ ...base, seen: 500, matched: 40, partial: true })).toBe(
      'In the last 14 days, this rule would have acted 40 times, out of 500 changes of this kind. Only the latest ones were looked at.',
    );
  });
});

describe('what a rule did', () => {
  const run = (outcome: RuleRun['outcome']): RuleRun => ({
    eventId: '00000000-0000-4000-8000-000000000000',
    depth: 0,
    outcome,
    note: null,
    at: '2026-12-22T10:00:00.000Z',
    issue: null,
  });
  test('what it passed over waits until asked for', () => {
    const runs = [run('unmatched'), run('applied'), run('own_change'), run('failed')];
    expect(runsWorthShowing(runs, false).map((r) => r.outcome)).toEqual(['applied', 'failed']);
    expect(runsWorthShowing(runs, true)).toHaveLength(4);
  });
});
