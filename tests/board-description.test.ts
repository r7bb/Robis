import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { PROJECT_DESCRIPTION_MAX } from '@robis/shared';
import { descriptionChange, isSaveKey } from '@robis/web/features/board/board-description.ts';
import {
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * A board's description: a line or two under its name on what the board
 * is for. Members write it, anyone in the workspace reads it, and clearing
 * the box takes it off.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

describe('what an editor leaves', () => {
  test('trimmed words, none for an empty box, nothing when unchanged', () => {
    expect(descriptionChange(null, '  Bugs for the web app  ')).toBe('Bugs for the web app');
    expect(descriptionChange('Bugs', '   ')).toBeNull();
    expect(descriptionChange('Bugs', ' Bugs ')).toBeUndefined();
    expect(descriptionChange(null, '')).toBeUndefined();
    expect(descriptionChange(undefined, '')).toBeUndefined();
  });

  test('Ctrl or Cmd with Enter saves; Enter alone is a new line', () => {
    expect(isSaveKey({ key: 'Enter', ctrlKey: true, metaKey: false })).toBe(true);
    expect(isSaveKey({ key: 'Enter', ctrlKey: false, metaKey: true })).toBe(true);
    expect(isSaveKey({ key: 'Enter', ctrlKey: false, metaKey: false })).toBe(false);
    expect(isSaveKey({ key: 's', ctrlKey: true, metaKey: false })).toBe(false);
  });
});

describe('on the board', () => {
  async function setUp() {
    const owner = await createActor('Owner');
    const member = await createActor('Member');
    const guest = await createActor('Guest');
    const workspace = await createWorkspace(owner);
    await addMember(owner, workspace.id, member, 'MEMBER');
    await addMember(owner, workspace.id, guest, 'GUEST');
    const project = await createProject(owner, workspace.id, 'Web App');
    const ws = `/workspaces/${workspace.id}`;
    const setDescription = (actor: typeof owner, description: string | null) =>
      request(`${ws}/projects/${project.id}`, {
        method: 'PATCH',
        actor,
        payload: { description },
      });
    const listed = async (actor: typeof owner) =>
      (
        (await request(`${ws}/projects`, { actor })).json().projects as {
          id: string;
          description: string | null;
        }[]
      ).find((p) => p.id === project.id)?.description;
    return { member, guest, setDescription, listed };
  }

  test('a member writes it, a guest reads it, and clearing takes it off', async () => {
    const { member, guest, setDescription, listed } = await setUp();
    expect((await setDescription(member, '  Bugs and polish for the web app ')).statusCode).toBe(
      200,
    );
    expect(await listed(guest)).toBe('Bugs and polish for the web app');
    expect((await setDescription(member, null)).statusCode).toBe(200);
    expect(await listed(guest)).toBeNull();
  });

  test('a guest cannot change it, and it has a length limit', async () => {
    const { member, guest, setDescription, listed } = await setUp();
    expect((await setDescription(guest, 'Mine now')).statusCode).toBe(403);
    expect((await setDescription(member, 'x'.repeat(PROJECT_DESCRIPTION_MAX + 1))).statusCode).toBe(
      400,
    );
    expect(await listed(member)).toBeNull();
  });
});
