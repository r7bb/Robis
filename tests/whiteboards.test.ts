import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { closeHarness, createActor, createWorkspace, request, resetDatabase } from './harness.ts';

/**
 * A whiteboard is a document of its own kind: made, listed and opened like
 * any document, its shapes kept in the same live CRDT, and said to be a
 * whiteboard so the page shows the board rather than the text editor.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

describe('whiteboards', () => {
  test('made as a whiteboard, listed and opened as one; a plain document stays text', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const ws = `/workspaces/${workspace.id}`;
    const board = await request(`${ws}/documents`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Launch plan', kind: 'whiteboard' },
    });
    expect(board.statusCode).toBe(201);
    expect(board.json().document.kind).toBe('whiteboard');
    const plain = await request(`${ws}/documents`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Notes' },
    });
    expect(plain.json().document.kind).toBe('text');
    const listed = (await request(`${ws}/documents`, { actor: owner })).json().documents as {
      title: string;
      kind: string;
    }[];
    expect(Object.fromEntries(listed.map((d) => [d.title, d.kind]))).toEqual({
      'Launch plan': 'whiteboard',
      Notes: 'text',
    });
    const opened = await request(`${ws}/documents/${board.json().document.id}`, { actor: owner });
    expect(opened.json().document.kind).toBe('whiteboard');
    expect(
      (
        await request(`${ws}/documents`, {
          method: 'POST',
          actor: owner,
          payload: { title: 'Odd', kind: 'spreadsheet' },
        })
      ).statusCode,
    ).toBe(400);
  });
});
