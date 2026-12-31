import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { serve } from '@robis/api/contract';
import { apiReferenceMarkdown, contract, contracts, openApiDocument, pathFor } from '@robis/shared';
import Fastify from 'fastify';
import { z } from 'zod';
import {
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Typed HTTP contracts (stage 2, item 20): each route is described once, in
 * @robis/shared, and the API serves it, the web app calls it and the OpenAPI
 * document describes it from that one description.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const ROOT = resolve(import.meta.dir, '..');

/** Served outside the API's contract: health and the like. */
const OUTSIDE: readonly string[] = [
  'GET /health',
  // The OpenAPI document itself (C7), for tools to import.
  'GET /openapi.json',
  // A calendar feed (B8): iCalendar text for calendar apps, not JSON.
  'GET /calendar/:file',
  // These answer with image bytes, streamed from storage, not JSON.
  'GET /workspaces/:workspaceId/attachments/:attachmentId',
  'GET /users/:userId/avatar',
  'GET /workspaces/:workspaceId/stories/:storyId/image',
  'GET /workspaces/:workspaceId/people/:userId/cover',
  'GET /workspaces/:workspaceId/messages/:messageId/image',
  'GET /workspaces/:workspaceId/direct-messages/:messageId/image',
  'GET /workspaces/:workspaceId/direct/download/:token',
  'GET /workspaces/:workspaceId/posts/:postId/photo',
  'GET /workspaces/:workspaceId/reimbursements/:requestId/receipts/:receiptId',
  // A workspace export (C6): a zip, streamed from storage, once.
  'GET /workspaces/:workspaceId/exports/:exportId/download/:token',
  // GitHub's webhook (C7): signed bytes from GitHub, not a client call.
  'POST /github/webhook/:workspaceId',
  // Slack's and Discord's commands: signed bytes from either, answered in their own shape.
  'POST /chat/slack/:workspaceId',
  'POST /chat/discord/:workspaceId',
  // An automation rule's incoming webhook: any JSON a sender posts, believed by its token.
  'POST /hooks/automations/:ruleId/:token',
  // A board's email hook: a mail the admin's Cloudflare Worker posts, believed by its signature.
  'POST /hooks/email/:token',
  // The mail provider's bounce and complaint reports: Brevo's own shape, believed by a bearer token.
  'POST /mail/events',
];

describe('route contracts', () => {
  test('every contract is served, and every served route has one', async () => {
    const { app } = await getHarness();
    const served = new Set(app.registeredRoutes.map((r) => `${r.method} ${r.url}`));
    const described = new Set(Object.values(contracts).map((c) => `${c.method} ${c.path}`));

    expect([...described].filter((route) => !served.has(route))).toEqual([]);
    const undescribed = [...served].filter(
      (route) => !described.has(route) && !OUTSIDE.includes(route),
    );
    expect(undescribed.sort()).toEqual([]);
    // Nothing listed apart has a contract after all.
    expect(OUTSIDE.filter((route) => described.has(route))).toEqual([]);
  });

  test('a response carries only what its contract names', async () => {
    const actor = await createActor('Owner');
    const workspace = await createWorkspace(actor, 'Contracted');
    const response = await request(`/workspaces/${workspace.id}`, { actor });
    expect(response.statusCode).toBe(200);
    expect(Object.keys(response.json().workspace).sort()).toEqual(
      Object.keys(contracts['workspaces.get'].response.shape.workspace.shape).sort(),
    );
  });

  test('an updated issue answers with its key, as every other issue answer does', async () => {
    // The update used to answer without it, while the web app's type said it was there.
    const actor = await createActor('Owner');
    const workspace = await createWorkspace(actor, 'Keys');
    const project = await createProject(actor, workspace.id);
    const created = await request(`/workspaces/${workspace.id}/projects/${project.id}/issues`, {
      method: 'POST',
      actor,
      payload: { title: 'Has a key' },
    });
    const { key } = created.json().issue;
    const updated = await request(`/workspaces/${workspace.id}/issues/${created.json().issue.id}`, {
      method: 'PATCH',
      actor,
      payload: { title: 'Still has a key' },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().issue).toMatchObject({ key, title: 'Still has a key' });
    expect(updated.json().issue).not.toHaveProperty('searchVector');
  });

  test('a document answer carries its title and dates, never its stored state', async () => {
    // Created and renamed documents used to answer with the whole row: the
    // editing state's bytes and the plain-text copy kept for search.
    const actor = await createActor('Owner');
    const workspace = await createWorkspace(actor, 'Docs');
    const created = await request(`/workspaces/${workspace.id}/documents`, {
      method: 'POST',
      actor,
      payload: { title: 'Plan' },
    });
    expect(created.statusCode).toBe(201);
    const renamed = await request(
      `/workspaces/${workspace.id}/documents/${created.json().document.id}`,
      { method: 'PATCH', actor, payload: { title: 'The plan' } },
    );
    for (const answer of [created.json().document, renamed.json().document]) {
      expect(Object.keys(answer).sort()).toEqual(
        [
          'createdAt',
          'draft',
          'id',
          'kind',
          // The seat that owns it (O1), if any.
          'ownerSeatId',
          'parentId',
          'projectId',
          // Its review dates, if it is reviewed: how often and since when.
          'reviewFrom',
          'reviewMonths',
          'reviewedAt',
          'title',
          'updatedAt',
        ].sort(),
      );
    }
  });

  test('a handler that answers outside its contract is a server error, not a reply', async () => {
    const app = Fastify();
    const route = contract({
      method: 'GET',
      path: '/broken',
      summary: 'Answers with the wrong shape.',
      response: z.object({ count: z.number() }),
    });
    // @ts-expect-error -- the handler's return type is checked against the contract too
    serve(app, route, {}, async () => ({ count: 'three' }));
    const response = await app.inject({ method: 'GET', url: '/broken' });
    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain('three');
    await app.close();
  });

  test('input is parsed before the handler sees it', async () => {
    const app = Fastify();
    const route = contract({
      method: 'POST',
      path: '/things/:id',
      summary: 'Echoes what it was given.',
      params: z.object({ id: z.uuid() }),
      body: z.object({ name: z.string().min(1) }),
      response: z.object({ id: z.string(), name: z.string() }),
    });
    serve(app, route, {}, async (_request, { params, body }) => ({
      id: params.id,
      name: body.name,
    }));
    const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
    const ok = await app.inject({ method: 'POST', url: `/things/${id}`, payload: { name: 'x' } });
    const echoed: unknown = ok.json();
    expect(echoed).toEqual({ id, name: 'x' });
    const badBody = await app.inject({ method: 'POST', url: `/things/${id}`, payload: {} });
    expect(badBody.statusCode).toBe(400);
    const badParam = await app.inject({
      method: 'POST',
      url: '/things/nope',
      payload: { name: 'x' },
    });
    expect(badParam.statusCode).toBe(400);
    await app.close();
  });

  test('paths are filled in and encoded, and a missing parameter is refused', () => {
    expect(pathFor('/workspaces/:workspaceId/activity', { workspaceId: 'a b' })).toBe(
      '/workspaces/a%20b/activity',
    );
    expect(() => pathFor('/workspaces/:workspaceId', {})).toThrow(/workspaceId/);
  });

  test('the OpenAPI document is generated from the contracts, and current', () => {
    const written = readFileSync(join(ROOT, 'docs/openapi.json'), 'utf8');
    expect(written).toBe(`${JSON.stringify(openApiDocument(), null, 2)}\n`);
  });

  test('the API reference people read is generated from them too, and current (C7)', () => {
    const page = readFileSync(join(ROOT, 'docs/API.md'), 'utf8');
    expect(page).toBe(apiReferenceMarkdown());
    expect(page).toContain('### `POST /workspaces/{workspaceId}/projects/{projectId}/issues`');
    expect(page).toContain(`${Object.keys(contracts).length} routes.`);
  });

  test('a running server serves its own OpenAPI document', async () => {
    const served = await request('/openapi.json');
    expect(served.statusCode).toBe(200);
    expect(served.json()).toEqual(JSON.parse(JSON.stringify(openApiDocument())));
  });
});
