import { afterEach, describe, expect, test } from 'bun:test';
import { ruleProblem } from '@robis/shared';
import { START } from '@robis/web/features/automations/rule-draft.ts';
import {
  actionDraftOf,
  actionOfDraft,
  actionsOfBranch,
  blankAction,
  branchesAllowed,
  canAddBranch,
  type Editor,
  editorFromDraft,
  editorOf,
  newBranch,
  ruleBodyOf,
  startSchedule,
  withTrigger,
} from '@robis/web/features/automations/rule-editor.ts';
import {
  branchHint,
  branchRunLine,
  hookCurl,
  nextRunLine,
  ruleSentence,
  runSubject,
  scheduleLabel,
  stepLine,
} from '@robis/web/features/automations/rule-model.ts';
import { setFormatLocale } from '@robis/web/lib/i18n/format.ts';

/**
 * The rule editor (schedules, incoming webhooks, branches): its state turns
 * into a rule the API takes and back, a trigger change drops what that
 * trigger cannot do, and each new kind of rule, run and try reads in words.
 */

afterEach(() => setFormatLocale('en', []));

const nameOf = (id: string) => (id === 'u1' ? 'Ada' : 'someone');
const BOARD = '11111111-1111-4111-8111-111111111111';
const ROOM = '22222222-2222-4222-8222-222222222222';

function editor(fields: Partial<Editor> = {}): Editor {
  return { ...editorFromDraft({ ...START, name: 'A rule' }), ...fields };
}

describe('the editor and the rule it makes', () => {
  test('a simple rule from the form, as it always was, with nothing more', () => {
    const body = ruleBodyOf(
      editor({ condition: { field: 'priority', op: 'is', value: 'URGENT', path: '' } }),
    );
    expect(body).toEqual({
      name: 'A rule',
      trigger: 'issue.created',
      conditions: [{ field: 'priority', op: 'is', value: 'URGENT' }],
      action: { kind: 'set_priority', priority: 'HIGH' },
      moreActions: [],
      branches: [],
      schedule: null,
    });
    expect(ruleProblem(body)).toBeNull();
  });

  test('a schedule goes only with a scheduled rule, and files from a template', () => {
    const scheduled = withTrigger(editor(), 'schedule');
    expect(scheduled.action.kind).toBe('file_issue');
    const body = ruleBodyOf({
      ...scheduled,
      schedule: { ...startSchedule('Europe/London'), every: 'week', weekday: 5 },
      action: { ...scheduled.action, projectId: BOARD, templateId: 'tpl' },
    });
    expect(body.schedule).toEqual({
      every: 'week',
      time: '09:00',
      weekday: 5,
      hours: 1,
      timeZone: 'Europe/London',
    });
    expect(body.action).toEqual({
      kind: 'file_issue',
      projectId: BOARD,
      templateId: 'tpl',
      title: '',
    });
    expect(ruleProblem(body)).toBeNull();
  });

  test('a webhook rule maps payload fields, and leaves out the ones not given', () => {
    const hooked = withTrigger(editor(), 'webhook.received');
    const filed = actionOfDraft({
      ...blankAction('file_issue'),
      projectId: BOARD,
      text: 'From the alert',
      titlePath: ' alert.title ',
    });
    expect(filed).toEqual({
      kind: 'file_issue',
      projectId: BOARD,
      templateId: null,
      title: 'From the alert',
      titlePath: 'alert.title',
    });
    expect(actionOfDraft({ ...blankAction('comment_by_key'), keyPath: 'issue.key' })).toEqual({
      kind: 'comment_by_key',
      keyPath: 'issue.key',
      body: '',
    });
    // A payload condition needs its field to look at.
    const half = { field: 'payload' as const, op: 'is' as const, value: 'high', path: '' };
    expect(ruleBodyOf({ ...hooked, condition: half }).conditions).toEqual([]);
    expect(
      ruleBodyOf({ ...hooked, condition: { ...half, path: 'alert.level' } }).conditions,
    ).toEqual([{ field: 'payload', op: 'is', value: 'high', path: 'alert.level' }]);
  });

  test('branches go out only once the rule has a condition, and stop after an otherwise', () => {
    const plain = editor({ branches: [newBranch('issue.created', true)] });
    expect(branchesAllowed(plain)).toBe(false);
    expect(ruleBodyOf(plain).branches).toEqual([]);

    const conditioned = editor({
      condition: { field: 'priority', op: 'is', value: 'URGENT', path: '' },
    });
    expect(canAddBranch(conditioned)).toBe(true);
    const withBranches = {
      ...conditioned,
      branches: [newBranch('issue.created', false), newBranch('issue.created', true)],
    };
    expect(canAddBranch(withBranches)).toBe(false);
    const body = ruleBodyOf(withBranches);
    expect(body.branches.map((b) => b.conditions.length)).toEqual([1, 0]);
    expect(ruleProblem(body)).toBeNull();
    expect(actionsOfBranch(body, 2)).toEqual(body.branches[1]!.actions);
    expect(actionsOfBranch(body, 0)).toEqual([body.action]);
    expect(actionsOfBranch(body, null)).toEqual([]);
  });

  test('another trigger drops what it cannot do', () => {
    const issueRule = editor({
      condition: { field: 'priority', op: 'is', value: 'URGENT', path: '' },
      action: blankAction('assign'),
      more: [blankAction('comment'), { ...blankAction('post_to_channel'), channelId: ROOM }],
      branches: [newBranch('issue.created', true)],
    });
    const scheduled = withTrigger(issueRule, 'schedule');
    expect(scheduled.condition.field).toBe('');
    expect(scheduled.action.kind).toBe('file_issue');
    expect(scheduled.more.map((a) => a.kind)).toEqual(['post_to_channel']);
    expect(scheduled.branches).toEqual([]);
    expect(ruleProblem(ruleBodyOf(scheduled))).toBeNull();
    // Among issue triggers, everything stays.
    expect(withTrigger(issueRule, 'issue.status_changed').branches).toHaveLength(1);
  });

  test('a saved rule comes back whole, or not at all', () => {
    const saved = {
      name: 'Triage',
      trigger: 'webhook.received' as const,
      conditions: [
        { field: 'payload' as const, op: 'is' as const, value: 'high', path: 'alert.level' },
      ],
      action: {
        kind: 'file_issue' as const,
        projectId: BOARD,
        templateId: null,
        title: '',
        titlePath: 'alert.title',
      },
      moreActions: [],
      branches: [
        {
          conditions: [],
          actions: [{ kind: 'post_to_channel' as const, channelId: ROOM, body: 'Low one' }],
        },
      ],
      schedule: null,
    };
    const held = editorOf(saved);
    expect(held).not.toBeNull();
    const body = ruleBodyOf(held!);
    expect(body.conditions).toEqual(saved.conditions);
    expect(body.action).toEqual(saved.action);
    expect(body.branches).toEqual(saved.branches);

    const twoOnABranch = {
      ...saved,
      branches: [{ conditions: [saved.conditions[0]!, saved.conditions[0]!], actions: [] }],
    };
    expect(editorOf(twoOnABranch)).toBeNull();
    expect(
      actionDraftOf({
        kind: 'move_matching',
        projectId: BOARD,
        status: 'DONE',
        conditions: [
          { field: 'status', op: 'is', value: 'IN_REVIEW' },
          { field: 'label', op: 'is', value: 'bug' },
        ],
      }),
    ).toBeNull();
  });
});

describe('the new rules in words', () => {
  test('a schedule, in English and Spanish', () => {
    const schedule = { ...startSchedule('Europe/London') };
    expect(scheduleLabel(schedule)).toBe('Every weekday at 09:00 (Europe/London)');
    expect(scheduleLabel({ ...schedule, every: 'week', weekday: 1 })).toBe(
      'Every Monday at 09:00 (Europe/London)',
    );
    expect(scheduleLabel({ ...schedule, every: 'hours', hours: 1 })).toBe(
      'Every hour (Europe/London)',
    );
    expect(scheduleLabel({ ...schedule, every: 'hours', hours: 6 }, 'es')).toBe(
      'Cada 6 horas (Europe/London)',
    );
    expect(
      ruleSentence(
        {
          trigger: 'schedule',
          conditions: [],
          action: { kind: 'file_issue', projectId: BOARD, templateId: null, title: 'Standup' },
          moreActions: [{ kind: 'post_to_channel', channelId: ROOM, body: 'Filed' }],
          schedule,
        },
        nameOf,
      ),
    ).toBe(
      'Every weekday at 09:00 (Europe/London), file an issue on a board and post in a channel.',
    );
  });

  test('a webhook rule with branches', () => {
    expect(
      ruleSentence(
        {
          trigger: 'webhook.received',
          conditions: [{ field: 'payload', op: 'is', value: 'high', path: 'alert.level' }],
          action: { kind: 'file_issue', projectId: BOARD, templateId: null, title: '' },
          branches: [
            {
              conditions: [{ field: 'payload', op: 'contains', value: 'db', path: 'service' }],
              actions: [{ kind: 'comment_by_key', keyPath: 'issue', body: '' }],
            },
            {
              conditions: [],
              actions: [
                { kind: 'move_matching', projectId: BOARD, status: 'DONE', conditions: [] },
              ],
            },
          ],
        },
        nameOf,
      ),
    ).toBe(
      'When a webhook arrives and its field “alert.level” is “high”, file an issue on a board. Otherwise, if its field “service” contains “db”, comment on the issue named in the payload. Otherwise, move matching issues to done.',
    );
  });

  test('what a run was about, and which branch it took', () => {
    const branches = [
      { conditions: [{ field: 'title' as const, op: 'is' as const, value: 'x' }], actions: [] },
      { conditions: [], actions: [] },
    ];
    expect(branchHint(null, branches)).toBeNull();
    expect(branchHint(0, branches)).toBeNull();
    expect(branchHint(1, branches)).toBe('branch 1');
    expect(branchHint(2, branches)).toBe('otherwise');
    expect(runSubject({ source: 'schedule', issue: null }, 'schedule')).toBe('On schedule');
    expect(runSubject({ source: 'webhook', issue: null }, 'webhook.received')).toBe(
      'From the webhook',
    );
    expect(runSubject({ source: 'event', issue: null }, 'document.changed')).toBe('a document');
    expect(runSubject({ source: 'event', issue: null }, 'issue.created')).toBe(
      'an issue since removed',
    );
    expect(
      runSubject({ source: 'event', issue: { id: 'i', key: 'A-1', title: 'T' } }, 'issue.created'),
    ).toBeNull();
  });

  test('trying a sample or the next run', () => {
    const step = { ok: true, text: null, count: null, issues: [] };
    expect(branchRunLine(null)).toBe('Nothing would run: no condition held.');
    expect(branchRunLine(0)).toBe('The rule’s own actions would run.');
    expect(branchRunLine(2, 'es')).toBe('Se ejecutaría la rama 2.');
    expect(
      stepLine({ ...step, kind: 'file_issue', text: 'Printer on fire' }, undefined, nameOf),
    ).toBe('Would file “Printer on fire”.');
    expect(stepLine({ ...step, kind: 'file_issue', ok: false }, undefined, nameOf)).toBe(
      'No title found, so nothing would be filed.',
    );
    expect(stepLine({ ...step, kind: 'comment_by_key', text: 'ENG-12' }, undefined, nameOf)).toBe(
      'Would comment on ENG-12.',
    );
    expect(stepLine({ ...step, kind: 'move_matching', count: 1 }, undefined, nameOf)).toBe(
      'Would move 1 issue.',
    );
    expect(stepLine({ ...step, kind: 'move_matching', count: 2 }, undefined, nameOf, 'es')).toBe(
      'Movería 2 tareas.',
    );
    expect(stepLine({ ...step, kind: 'post_to_channel', text: 'ops' }, undefined, nameOf)).toBe(
      'Would post in #ops.',
    );
    expect(stepLine({ ...step, kind: 'assign' }, { kind: 'assign', userId: 'u1' }, nameOf)).toBe(
      'Would assign it to Ada.',
    );
  });

  test('a next run reads on the rule’s own clock', () => {
    setFormatLocale('en', ['en-GB']);
    // 09:00 in London in winter is 09:00 UTC; in New York it is 04:00.
    expect(nextRunLine('2026-12-28T09:00:00.000Z', 'Europe/London')).toContain('09:00');
    expect(nextRunLine('2026-12-28T09:00:00.000Z', 'America/New_York')).toContain('04:00');
    expect(nextRunLine('2026-12-28T09:00:00.000Z', 'Not/AZone')).toContain('09:00');
  });

  test('a curl line to try an address', () => {
    expect(hookCurl('https://robis.me/api/hooks/automations/r/t')).toBe(
      `curl -X POST 'https://robis.me/api/hooks/automations/r/t' -H 'content-type: application/json' -d '{"title":"Printer on fire"}'`,
    );
  });
});
