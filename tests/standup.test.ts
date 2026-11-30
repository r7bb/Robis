import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  describeIntent,
  interpret,
  LOOKING_INTENTS,
  standupSince,
  standupText,
} from '@robis/shared';
import {
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  request,
  resetDatabase,
} from './harness.ts';

/** A standup from what really happened: done, doing, blocked. No model, nothing sent. */

beforeEach(resetDatabase);
afterAll(closeHarness);

describe('asking for one', () => {
  test('read from plain requests, and only looks', () => {
    for (const asked of [
      'standup',
      'Sapha, draft my standup please',
      'write my stand-up update',
      'what did I do yesterday?',
    ]) {
      expect(interpret(asked)).toEqual({ kind: 'standup' });
    }
    expect(interpret('stand up the server')).toBeNull();
    expect(LOOKING_INTENTS.has('standup')).toBe(true);
    expect(describeIntent({ kind: 'standup' })).toBe('Draft your standup');
  });
});

describe('since when', () => {
  test('the start of the last working day: Friday, for a Monday, a Sunday or a Saturday', () => {
    const wednesday = new Date(2026, 11, 2, 9, 30);
    expect(standupSince(wednesday)).toEqual(new Date(2026, 11, 1));
    const monday = new Date(2026, 10, 30, 9, 30);
    expect(standupSince(monday)).toEqual(new Date(2026, 10, 27));
    const sunday = new Date(2026, 10, 29, 9, 30);
    expect(standupSince(sunday)).toEqual(new Date(2026, 10, 27));
    const saturday = new Date(2026, 10, 28, 9, 30);
    expect(standupSince(saturday)).toEqual(new Date(2026, 10, 27));
  });
});

describe('the words', () => {
  test('three short sections, each saying so when empty', () => {
    expect(
      standupText({
        done: [{ key: 'WEB-3', title: 'Fix login' }],
        doing: [],
        blocked: [{ key: 'WEB-9', title: 'Ship pricing', waitingOn: ['WEB-2', 'APP-4'] }],
      }),
    ).toBe(
      [
        'Yesterday:',
        '- WEB-3 Fix login',
        '',
        'Today:',
        '- Nothing under way',
        '',
        'Blocked:',
        '- WEB-9 Ship pricing (waiting on WEB-2, APP-4)',
      ].join('\n'),
    );
  });
});

describe('from the workspace', () => {
  test('mine only: finished since, under way, and held up by unfinished work', async () => {
    const me = await createActor('Me');
    const workspace = await createWorkspace(me);
    const project = await createProject(me, workspace.id, 'Web');
    const ws = `/workspaces/${workspace.id}`;
    const file = async (title: string, status = 'TODO', mine = true) =>
      (
        await request(`${ws}/projects/${project.id}/issues`, {
          method: 'POST',
          actor: me,
          payload: { title, status, ...(mine ? { assigneeId: me.id } : {}) },
        })
      ).json().issue as { id: string; key: string };
    const since = new Date(Date.now() - 60_000).toISOString();
    const done = await file('Fix login');
    await request(`${ws}/issues/${done.id}`, {
      method: 'PATCH',
      actor: me,
      payload: { status: 'DONE' },
    });
    const doing = await file('Draft pricing', 'IN_PROGRESS');
    await file('Not mine', 'IN_PROGRESS', false);
    const held = await file('Ship pricing');
    const blocker = await file('Agree prices', 'TODO', false);
    await request(`${ws}/issues/${held.id}/blocked-by`, {
      method: 'POST',
      actor: me,
      payload: { blockerId: blocker.id },
    });

    const answer = (
      await request(`${ws}/standup?since=${encodeURIComponent(since)}`, { actor: me })
    ).json();
    expect(answer.done.map((i: { key: string }) => i.key)).toEqual([done.key]);
    expect(answer.doing.map((i: { key: string }) => i.key)).toEqual([doing.key]);
    expect(answer.blocked).toEqual([
      expect.objectContaining({ key: held.key, waitingOn: [blocker.key] }),
    ]);
  });
});
