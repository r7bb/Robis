import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  auditEvents,
  documents,
  documentTemplates,
  loadDocument,
  recordUpdate,
} from '@robis/database';
import { DOCUMENT_TEMPLATES_MAX } from '@robis/shared';
import { and, asc, eq } from 'drizzle-orm';
import * as Y from 'yjs';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Document templates: the words a new text document starts with, kept for
 * the workspace. Members make, change and use them; guests read them; a
 * text document's words as they read now are kept as one; whoever made
 * one, or an admin, changes or removes it; a workspace keeps a capped
 * number; and another workspace neither sees nor touches them.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const BRIEF = {
  name: 'Project brief',
  description: 'For a new piece of work',
  content: '# Project brief\n\n## Why\n\n## What done looks like\n',
};

type Template = {
  id: string;
  name: string;
  description: string | null;
  content: string;
  createdBy: string | null;
};

async function setUp() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const ws = `/workspaces/${workspace.id}`;
  const make = (actor: Actor, payload: Record<string, unknown>) =>
    request(`${ws}/document-templates`, { method: 'POST', actor, payload });
  const start = (actor: Actor, templateId: string, payload: Record<string, unknown> = {}) =>
    request(`${ws}/document-templates/${templateId}/documents`, {
      method: 'POST',
      actor,
      payload,
    });
  const change = (actor: Actor, templateId: string, payload: Record<string, unknown>) =>
    request(`${ws}/document-templates/${templateId}`, { method: 'PATCH', actor, payload });
  const remove = (actor: Actor, templateId: string) =>
    request(`${ws}/document-templates/${templateId}`, { method: 'DELETE', actor });
  const save = (actor: Actor, documentId: string, payload: Record<string, unknown>) =>
    request(`${ws}/documents/${documentId}/template`, { method: 'POST', actor, payload });
  const textOf = async (actor: Actor, documentId: string) =>
    (await request(`${ws}/documents/${documentId}`, { actor })).json().document.text as string;
  const list = async (actor: Actor) =>
    (await request(`${ws}/document-templates`, { actor })).json().templates as Template[];
  return { owner, workspace, ws, make, start, change, remove, save, textOf, list };
}

async function made(answer: { statusCode: number; json: () => { template: Template } }) {
  expect(answer.statusCode).toBe(201);
  return answer.json().template;
}

describe('document templates', () => {
  test('made, listed, changed, and removed', async () => {
    const { owner, make, change, remove, list } = await setUp();
    const template = await made(await make(owner, BRIEF));
    expect(template).toMatchObject({ ...BRIEF, createdBy: owner.id });
    await made(await make(owner, { name: '  Meeting notes ', content: 'Agenda:\n' }));

    expect((await list(owner)).map((t) => t.name)).toEqual(['Meeting notes', 'Project brief']);

    const changed = await change(owner, template.id, {
      name: 'Brief',
      description: null,
      content: 'Why:\n',
    });
    expect(changed.statusCode).toBe(200);
    expect(changed.json().template).toMatchObject({
      name: 'Brief',
      description: null,
      content: 'Why:\n',
    });

    expect((await remove(owner, template.id)).statusCode).toBe(204);
    expect((await list(owner)).map((t) => t.name)).toEqual(['Meeting notes']);
    expect((await remove(owner, template.id)).statusCode).toBe(404);
  });

  test('a document made from one starts with its words, titled as it unless told', async () => {
    const { owner, make, start, textOf } = await setUp();
    const template = await made(await make(owner, BRIEF));

    const named = await start(owner, template.id);
    expect(named.statusCode).toBe(201);
    const document = named.json().document;
    expect(document).toMatchObject({ title: 'Project brief', kind: 'text', parentId: null });
    expect(await textOf(owner, document.id)).toBe(BRIEF.content);

    const titled = await start(owner, template.id, {
      title: 'Search revamp',
      parentId: document.id,
    });
    expect(titled.statusCode).toBe(201);
    expect(titled.json().document).toMatchObject({
      title: 'Search revamp',
      parentId: document.id,
    });
    expect(await textOf(owner, titled.json().document.id)).toBe(BRIEF.content);

    // Searchable at once, before anyone opens it.
    const { ownerDb } = await getHarness();
    const [stored] = await ownerDb
      .select({ searchText: documents.searchText })
      .from(documents)
      .where(eq(documents.id, document.id));
    expect(stored!.searchText).toBe(BRIEF.content);
  });

  test('a text document is kept as a template as it reads now', async () => {
    const { owner, make, start, save, list } = await setUp();
    const template = await made(
      await make(owner, { name: 'Decision record', content: 'Decision:' }),
    );
    const document = (await start(owner, template.id)).json().document;

    // Typed after it was made, as the editor stores it: an update on the log.
    const { db } = await getHarness();
    const replica = await loadDocument(db, document.id);
    const before = Y.encodeStateVector(replica);
    replica.getText('content').insert('Decision:'.length, ' ship it on Monday');
    await recordUpdate(db, document.id, Y.encodeStateAsUpdate(replica, before));

    const kept = await made(
      await save(owner, document.id, { name: 'Our decision', description: 'Filled in' }),
    );
    expect(kept).toMatchObject({
      name: 'Our decision',
      description: 'Filled in',
      content: 'Decision: ship it on Monday',
    });
    expect((await list(owner)).length).toBe(2);
  });

  test('a whiteboard is not kept as a template', async () => {
    const { owner, ws, save } = await setUp();
    const board = (
      await request(`${ws}/documents`, {
        method: 'POST',
        actor: owner,
        payload: { title: 'Sketch', kind: 'whiteboard' },
      })
    ).json().document;
    const refused = await save(owner, board.id, { name: 'Sketch' });
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe('not_text');
  });

  test('a guest reads them but neither makes, saves nor uses one; a member changes only their own', async () => {
    const { owner, workspace, make, start, change, remove, save, list } = await setUp();
    const guest = await createActor('Guest');
    const member = await createActor('Member');
    await addMember(owner, workspace.id, guest, 'GUEST');
    await addMember(owner, workspace.id, member, 'MEMBER');

    const template = await made(await make(owner, BRIEF));
    expect((await list(guest)).map((t) => t.name)).toEqual(['Project brief']);
    expect((await make(guest, BRIEF)).statusCode).toBe(403);
    expect((await start(guest, template.id)).statusCode).toBe(403);
    const document = (await start(owner, template.id)).json().document;
    expect((await save(guest, document.id, { name: 'Mine' })).statusCode).toBe(403);
    expect((await change(guest, template.id, { name: 'Mine' })).statusCode).toBe(403);
    expect((await remove(guest, template.id)).statusCode).toBe(403);

    // A member uses the owner's, but changes and removes only their own.
    expect((await start(member, template.id)).statusCode).toBe(201);
    expect((await change(member, template.id, { name: 'Mine' })).statusCode).toBe(403);
    expect((await remove(member, template.id)).statusCode).toBe(403);
    const theirs = await made(await make(member, { name: 'Standup', content: 'Yesterday:' }));
    expect((await change(member, theirs.id, { content: 'Today:' })).statusCode).toBe(200);
    // An admin changes and removes anyone's.
    expect((await remove(owner, theirs.id)).statusCode).toBe(204);
  });

  test(`a workspace keeps up to ${DOCUMENT_TEMPLATES_MAX}`, async () => {
    const { owner, workspace, make, save, start } = await setUp();
    const { ownerDb } = await getHarness();
    await ownerDb.insert(documentTemplates).values(
      Array.from({ length: DOCUMENT_TEMPLATES_MAX }, (_, index) => ({
        workspaceId: workspace.id,
        name: `Template ${index}`,
        content: '',
        createdBy: owner.id,
      })),
    );
    const refused = await make(owner, BRIEF);
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe('too_many_templates');

    const [one] = await ownerDb
      .select({ id: documentTemplates.id })
      .from(documentTemplates)
      .where(eq(documentTemplates.workspaceId, workspace.id))
      .limit(1);
    const document = (await start(owner, one!.id)).json().document;
    const alsoRefused = await save(owner, document.id, { name: 'One more' });
    expect(alsoRefused.statusCode).toBe(400);
    expect(alsoRefused.json().error).toBe('too_many_templates');
  });

  test('another workspace’s template and document are not found', async () => {
    const { owner, make, start, save } = await setUp();
    const template = await made(await make(owner, BRIEF));
    const document = (await start(owner, template.id)).json().document;

    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger);
    const there = `/workspaces/${theirs.id}`;
    const asStranger = (method: string, path: string, payload?: Record<string, unknown>) =>
      request(`${there}${path}`, { method: method as 'POST', actor: stranger, payload });

    expect(
      (await asStranger('POST', `/document-templates/${template.id}/documents`, {})).statusCode,
    ).toBe(404);
    expect(
      (await asStranger('PATCH', `/document-templates/${template.id}`, { name: 'Taken' }))
        .statusCode,
    ).toBe(404);
    expect((await asStranger('DELETE', `/document-templates/${template.id}`)).statusCode).toBe(404);
    expect(
      (await asStranger('POST', `/documents/${document.id}/template`, { name: 'Taken' }))
        .statusCode,
    ).toBe(404);
    expect(
      (await request(`${there}/document-templates`, { actor: stranger })).json().templates,
    ).toEqual([]);
    // Nor in its own workspace by a made-up id.
    expect((await start(owner, '00000000-0000-4000-8000-000000000000')).statusCode).toBe(404);
    expect((await save(owner, 'not-an-id', { name: 'x' })).statusCode).toBe(404);
  });
});

describe('the audit trail', () => {
  test('making, saving, changing and removing a template are each written once, by name', async () => {
    const { owner, workspace, make, start, change, remove, save } = await setUp();
    const template = await made(await make(owner, BRIEF));
    const document = (await start(owner, template.id)).json().document;
    const kept = await made(await save(owner, document.id, { name: 'Kept' }));
    await change(owner, template.id, { name: 'Brief' });
    await remove(owner, template.id);

    const { ownerDb } = await getHarness();
    const events = await ownerDb
      .select({
        type: auditEvents.eventType,
        entity: auditEvents.entityId,
        payload: auditEvents.payload,
      })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspace.id),
          eq(auditEvents.entityType, 'document_template'),
        ),
      )
      .orderBy(asc(auditEvents.seq));
    expect(events.map((event) => [event.type, event.entity])).toEqual([
      ['document_template.created', template.id],
      ['document_template.created', kept.id],
      ['document_template.updated', template.id],
      ['document_template.removed', template.id],
    ]);
    expect(events.map((event) => JSON.parse(String(event.payload)))).toEqual([
      { name: 'Project brief' },
      { name: 'Kept', documentId: document.id },
      { name: 'Brief', from: 'Project brief', fields: ['name'] },
      { name: 'Brief' },
    ]);

    const [created] = await ownerDb
      .select({ payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(eq(auditEvents.entityId, document.id), eq(auditEvents.eventType, 'document.created')),
      );
    expect(JSON.parse(String(created!.payload))).toEqual({
      title: 'Project brief',
      projectId: null,
      templateId: template.id,
    });
  });
});
