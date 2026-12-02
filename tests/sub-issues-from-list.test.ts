import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { listItems, newListItems, SUB_ISSUES_FROM_LIST_MAX } from '@robis/shared';
import {
  ACTOR_PASSWORD,
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * A list in an issue's description made into its sub-issues at once: the
 * list's items read from the text, made on the issue's board in one go,
 * any it already has skipped, so making them again adds nothing.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

describe('reading a list', () => {
  test('bullets, numbers and checkboxes, markers off, each once, the rest left alone', () => {
    const text = [
      'We need to get the launch out.',
      '',
      '- Book the room',
      '* Send the invites',
      '+ Order food',
      '• Print badges',
      '1. Write the talk',
      '2) Rehearse it',
      '- [ ] Test the projector',
      '[x] Hire a photographer',
      '- book the room',
      '-not a bullet',
      '   - Indented still counts  ',
    ].join('\n');
    expect(listItems(text)).toEqual([
      'Book the room',
      'Send the invites',
      'Order food',
      'Print badges',
      'Write the talk',
      'Rehearse it',
      'Test the projector',
      'Hire a photographer',
      'Indented still counts',
    ]);
    expect(listItems(null)).toEqual([]);
    // A line built to make a careless pattern backtrack reads at once.
    const started = performance.now();
    expect(listItems(`- x${' '.repeat(20_000)}y`)).toEqual([
      `x${' '.repeat(20_000)}y`.slice(0, 200).trim(),
    ]);
    expect(performance.now() - started).toBeLessThan(100);
    expect(listItems('No list here.')).toEqual([]);
  });

  test('only the items not already sub-issues, at most the cap', () => {
    expect(newListItems('- One\n- Two\n- Three', ['two', 'Four'])).toEqual(['One', 'Three']);
    const long = Array.from({ length: 40 }, (_, i) => `- Item ${i}`).join('\n');
    expect(newListItems(long, [])).toHaveLength(SUB_ISSUES_FROM_LIST_MAX);
  });
});

describe('making them', () => {
  test('on the issue’s board, under it; again, nothing new; a guest or stranger refused', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const board = await createProject(owner, workspace.id, 'Launch');
    const ws = `/workspaces/${workspace.id}`;
    const parent = (
      await request(`${ws}/projects/${board.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title: 'Run the launch' },
      })
    ).json().issue as { id: string };
    const make = (titles: string[], actor = owner) =>
      request(`${ws}/issues/${parent.id}/sub-issues/from-list`, {
        method: 'POST',
        actor,
        payload: { titles },
      });

    const first = await make(['Book the room', 'Send invites', 'book the room']);
    expect(first.statusCode).toBe(201);
    expect(first.json().created.map((c: { title: string }) => c.title)).toEqual([
      'Book the room',
      'Send invites',
    ]);
    expect(first.json().skipped).toBe(1);

    const again = await make(['Book the room', 'Send invites', 'Order food']);
    expect(again.json().created.map((c: { title: string }) => c.title)).toEqual(['Order food']);
    expect(again.json().skipped).toBe(2);

    const page = (await request(`${ws}/issues/${parent.id}`, { actor: owner })).json();
    const children = page.issue.children ?? page.children;
    expect(children.map((c: { title: string }) => c.title).sort()).toEqual([
      'Book the room',
      'Order food',
      'Send invites',
    ]);
    const listed = (await request(`${ws}/projects/${board.id}/issues`, { actor: owner })).json()
      .issues as { title: string }[];
    expect(listed).toHaveLength(4);

    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    expect((await make(['Sneak in'], guest)).statusCode).toBe(403);
    // A token files issues one at a time instead, through triage if on.
    const made = await request('/me/tokens', {
      method: 'POST',
      actor: owner,
      payload: { name: 'script', write: true, password: ACTOR_PASSWORD, lifetimeDays: 30 },
    });
    expect(made.statusCode).toBe(201);
    const viaToken = await request(`${ws}/issues/${parent.id}/sub-issues/from-list`, {
      method: 'POST',
      headers: { authorization: `Bearer ${made.json().secret}` },
      payload: { titles: ['By token'] },
    });
    expect(viaToken.statusCode).toBe(403);
    const stranger = await createActor('Stranger');
    expect((await make(['Sneak in'], stranger)).statusCode).toBe(404);
  });

  test('two presses at once make each item once', async () => {
    const owner = await createActor('Racer');
    const workspace = await createWorkspace(owner);
    const board = await createProject(owner, workspace.id, 'Race');
    const ws = `/workspaces/${workspace.id}`;
    const parent = (
      await request(`${ws}/projects/${board.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title: 'Plan it' },
      })
    ).json().issue as { id: string };
    const make = (titles: string[]) =>
      request(`${ws}/issues/${parent.id}/sub-issues/from-list`, {
        method: 'POST',
        actor: owner,
        payload: { titles },
      });
    const [a, b] = await Promise.all([
      make(['Hire a photographer']),
      make(['Hire a photographer']),
    ]);
    expect(a.json().created.length + b.json().created.length).toBe(1);
    // A list empty or longer than 25 is refused.
    expect((await make([])).statusCode).toBe(400);
  });

  test('a list longer than 25 is refused', async () => {
    const owner = await createActor('Long');
    const workspace = await createWorkspace(owner);
    const board = await createProject(owner, workspace.id, 'Long');
    const ws = `/workspaces/${workspace.id}`;
    const parent = (
      await request(`${ws}/projects/${board.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title: 'Plan it' },
      })
    ).json().issue as { id: string };
    const answer = await request(`${ws}/issues/${parent.id}/sub-issues/from-list`, {
      method: 'POST',
      actor: owner,
      payload: { titles: Array.from({ length: 26 }, (_, i) => `T${i}`) },
    });
    expect(answer.statusCode).toBe(400);
  });
});
