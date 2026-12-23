import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { type Contract, contracts, pathFor } from '@robis/shared';
import { directWorkspace, joined, say, sendPicture, startWith } from './direct-harness.ts';
import {
  ACTOR_PASSWORD,
  type Actor,
  closeHarness,
  createActor,
  createWorkspace,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * The access model, as a table: every direct route, asked by everyone who
 * is not a current participant (a member, an admin, an owner, a guest, an
 * outsider, someone removed, an agent's token, a participant's own
 * personal token), answers 404 with the very body an unknown id gets. A
 * direct contract missing from the table fails the test, so a new route
 * cannot arrive unchecked.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Scope = 'conversation' | 'message' | 'workspace';

/**
 * Each direct route: what it is keyed by, and a body that would pass its
 * schema, so a refusal is the access check's and never a 400's.
 */
const TABLE: Record<string, { scope: Scope; body?: unknown; query?: string }> = {
  'direct.get': { scope: 'conversation' },
  'direct.messages': { scope: 'conversation' },
  'direct.send': { scope: 'conversation', body: { body: 'Let me in' } },
  'direct.markRead': { scope: 'conversation' },
  'direct.markUnread': {
    scope: 'conversation',
    body: { messageId: '00000000-0000-4000-8000-000000000000' },
  },
  'direct.leave': { scope: 'conversation' },
  'direct.mute': { scope: 'conversation' },
  'direct.unmute': { scope: 'conversation' },
  'direct.pins': { scope: 'conversation' },
  'direct.readers': { scope: 'conversation' },
  'direct.createImage': { scope: 'conversation' },
  'direct.update': { scope: 'message', body: { body: 'Changed' } },
  'direct.delete': { scope: 'message' },
  'direct.react': { scope: 'message' },
  'direct.unreact': { scope: 'message' },
  'direct.pin': { scope: 'message' },
  'direct.unpin': { scope: 'message' },
  'direct.report': { scope: 'message', body: { includeIds: [] } },
  'answerReminders.setDirect': { scope: 'message', body: { after: 'hour' } },
  // Workspace-wide: yours alone, so a member who is in nothing reads an
  // empty list; tokens and outsiders are refused all the same.
  'direct.list': { scope: 'workspace' },
  'direct.start': { scope: 'workspace', body: { userIds: [] } },
  'workspaces.setDirectMessagesEnabled': { scope: 'workspace', body: { enabled: false } },
  'direct.blocks': { scope: 'workspace' },
  'direct.block': { scope: 'workspace' },
  'direct.unblock': { scope: 'workspace' },
  // The admins' queue: a member is refused (403, as they know the workspace); tokens get the 404.
  'direct.reports': { scope: 'workspace' },
  'direct.resolveReport': { scope: 'workspace' },
  'direct.search': { scope: 'workspace', query: '?q=only' },
  'direct.downloadLink': { scope: 'workspace' },
  'workspaces.setDirectRetention': { scope: 'workspace', body: { days: null } },
};

/** Direct routes outside the contracts (they answer with bytes): asked the same way. */
const RAW: { method: 'GET'; path: string; scope: Scope }[] = [
  {
    method: 'GET',
    path: '/workspaces/:workspaceId/direct-messages/:messageId/image',
    scope: 'message',
  },
  // A well-formed token that names no link: refused like everything else.
  { method: 'GET', path: '/workspaces/:workspaceId/direct/download/:token', scope: 'workspace' },
];

/** Every direct route lives under one prefix: `/direct`, `/direct-messages`, `/direct-reports`. */
const isDirect = (route: Contract) => route.path.startsWith('/workspaces/:workspaceId/direct');

const directContracts = Object.entries(contracts).filter(([, route]) => isDirect(route));

type Ask = { actor?: Actor; headers?: Record<string, string> };
type Target = { workspaceId: string; conversationId: string; messageId: string };

async function ask(
  who: Ask,
  method: string,
  path: string,
  body: unknown,
): Promise<{ status: number; body: string }> {
  const response = await request(path, {
    method: method as 'GET',
    actor: who.actor,
    headers: who.headers,
    payload: body as never,
  });
  return { status: response.statusCode, body: response.body };
}

function paramsFor(target: Target, other: string) {
  return {
    workspaceId: target.workspaceId,
    conversationId: target.conversationId,
    messageId: target.messageId,
    userId: other,
    reportId: crypto.randomUUID(),
    reaction: 'ok',
    token: 'A'.repeat(43),
  };
}

/** Every keyed route, asked by `who` about `target`: each must be the 404 an unknown id gets. */
async function refusedEverywhere(who: Ask, target: Target, other: string, unknown: string) {
  const answers: string[] = [];
  for (const [name, route] of directContracts) {
    const row = TABLE[name]!;
    if (row.scope === 'workspace') continue;
    const path = pathFor(route.path, paramsFor(target, other));
    const got = await ask(who, route.method, path, row.body);
    if (got.status !== 404 || got.body !== unknown)
      answers.push(`${name}: ${got.status} ${got.body}`);
  }
  for (const raw of RAW) {
    if (raw.scope === 'workspace') continue;
    const got = await ask(who, raw.method, pathFor(raw.path, paramsFor(target, other)), undefined);
    if (got.status !== 404) answers.push(`${raw.path}: ${got.status}`);
  }
  return answers;
}

async function agentToken(owner: Actor, workspaceId: string) {
  const response = await request(`/workspaces/${workspaceId}/agents`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Reader', role: 'MEMBER' },
  });
  return response.json().token.secret as string;
}

async function personalToken(actor: Actor) {
  const response = await request('/me/tokens', {
    method: 'POST',
    actor,
    payload: { name: 'Mine', write: true, lifetimeDays: null, password: ACTOR_PASSWORD },
  });
  return response.json().secret as string;
}

const bearer = (secret: string) => ({ authorization: `Bearer ${secret}` });

describe('the access table', () => {
  test('every direct contract is in the table', () => {
    expect(directContracts.length).toBeGreaterThan(0);
    const missing = directContracts.map(([name]) => name).filter((name) => !(name in TABLE));
    expect(missing).toEqual([]);
  });

  test('everyone who is not a current participant gets the 404 an unknown id gets', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const admin = await joined(owner, workspace.id, 'Admin', 'ADMIN');
    const member = await joined(owner, workspace.id, 'Member', 'MEMBER');
    const guest = await joined(owner, workspace.id, 'Guest', 'GUEST');
    const id = await startWith(sam, workspace.id, ana);
    await say(sam, workspace.id, id, 'Only for Ana');
    // The message every keyed route is asked about carries a picture, so its route is asked too.
    const sent = await sendPicture(sam, workspace.id, id);
    expect(sent.statusCode).toBe(201);
    const message = sent.json().message as { id: string };
    const target = { workspaceId: workspace.id, conversationId: id, messageId: message.id };

    // What an id that names nothing gets, asked by a participant.
    const unknownConversation = await ask(
      { actor: sam },
      'GET',
      `/workspaces/${workspace.id}/direct/${crypto.randomUUID()}`,
      undefined,
    );
    expect(unknownConversation.status).toBe(404);
    const unknown = unknownConversation.body;

    // Someone removed from the workspace, then back: their old conversation is not theirs.
    const removed = await joined(owner, workspace.id, 'Removed', 'MEMBER');
    const theirs = await startWith(sam, workspace.id, removed);
    const theirMessage = await say(removed, workspace.id, theirs, 'Before I went');
    await request(`/workspaces/${workspace.id}/members/${removed.id}`, {
      method: 'DELETE',
      actor: owner,
    });

    const outsider = await createActor('Outsider');
    const elsewhere = await createWorkspace(outsider, 'Elsewhere');
    expect(elsewhere.id).toBeTruthy();

    const agent = await agentToken(owner, workspace.id);
    const samsToken = await personalToken(sam);

    const askers: [string, Ask, Target][] = [
      ['a member not in it', { actor: member }, target],
      ['an admin', { actor: admin }, target],
      ['an owner', { actor: owner }, target],
      ['a guest', { actor: guest }, target],
      ['an outsider', { actor: outsider }, target],
      [
        'a removed participant',
        { actor: removed },
        { workspaceId: workspace.id, conversationId: theirs, messageId: theirMessage.id },
      ],
      ['an agent token', { headers: bearer(agent) }, target],
      ["a participant's personal token", { headers: bearer(samsToken) }, target],
    ];
    for (const [who, asker, aim] of askers) {
      expect({ who, refusals: await refusedEverywhere(asker, aim, ana.id, unknown) }).toEqual({
        who,
        refusals: [],
      });
    }

    // The participants themselves still read it.
    const read = await request(`/workspaces/${workspace.id}/direct/${id}/messages`, { actor: ana });
    expect(read.statusCode).toBe(200);
  });

  test('workspace-wide direct routes refuse tokens and outsiders with the same 404', async () => {
    const { owner, workspace, sam } = await directWorkspace();
    const outsider = await createActor('Outsider');
    const agent = await agentToken(owner, workspace.id);
    const ownersToken = await personalToken(owner);
    const samsToken = await personalToken(sam);
    const unknown = (
      await ask(
        { actor: sam },
        'GET',
        `/workspaces/${workspace.id}/direct/${crypto.randomUUID()}`,
        undefined,
      )
    ).body;

    for (const [name, route] of directContracts) {
      const row = TABLE[name]!;
      if (row.scope !== 'workspace') continue;
      const path =
        pathFor(
          route.path,
          paramsFor({ workspaceId: workspace.id, conversationId: '', messageId: '' }, sam.id),
        ) + (row.query ?? '');
      for (const who of [
        { headers: bearer(agent) },
        { headers: bearer(ownersToken) },
        { headers: bearer(samsToken) },
        { actor: outsider },
      ]) {
        const got = await ask(who, route.method, path, row.body);
        expect({ name, status: got.status, body: got.body }).toEqual({
          name,
          status: 404,
          body: unknown,
        });
      }
    }
    for (const raw of RAW.filter((route) => route.scope === 'workspace')) {
      const path = pathFor(
        raw.path,
        paramsFor({ workspaceId: workspace.id, conversationId: '', messageId: '' }, sam.id),
      );
      for (const who of [
        { headers: bearer(agent) },
        { headers: bearer(samsToken) },
        { actor: outsider },
        { actor: sam },
      ]) {
        const got = await ask(who, raw.method, path, undefined);
        expect({ path, status: got.status, body: got.body }).toEqual({
          path,
          status: 404,
          body: unknown,
        });
      }
    }
  });
});
