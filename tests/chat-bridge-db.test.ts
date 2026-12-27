import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { createHmac, generateKeyPairSync, sign } from 'node:crypto';
import {
  auditEvents,
  CHAT_POST_JOB,
  chatBridges,
  chatFeeds,
  chatIdentities,
  chatLinkRequests,
  issues,
  jobs,
  projects,
  pruneExpiredChatLinks,
  users,
} from '@robis/database';
import { TERMS_VERSION } from '@robis/shared';
import { chatPostHandler } from '@robis/worker/chat-post';
import { and, eq } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Slack and Discord, with the database (`chat-bridge.ts`). Done when: only
 * admins connect, and a key or address never comes back in full; a command
 * is believed only when signed, only once (however its signature is
 * written), and only from the team the app is pinned to; someone not
 * linked is told to link; `/robis link`, then signing in and typing its
 * code, links them, and a wrong code five times voids it; an account linked
 * to one member is never quietly moved to another; a linked member files an
 * issue as themselves only once settled in, and only on an open board; the
 * link is in their account's copy and goes when they leave; and a board's
 * news is queued for, and posted to, only Slack's or Discord's own webhook.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const SECRET = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
const SLACK_HOOK = 'https://hooks.slack.com/services/T000/B000/abcdWXYZ';

async function setUp() {
  const owner = await createActor('Owner');
  const member = await createActor('Member');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id, 'Web App');
  await addMember(owner, workspace.id, member, 'MEMBER');
  return { owner, member, workspace, project };
}

const connect = (actor: Actor, workspaceId: string, provider: string, body: object) =>
  request(`/workspaces/${workspaceId}/chat/${provider}`, { method: 'PUT', actor, payload: body });

type SlackOptions = { secret?: string; at?: number; team?: string; user?: string; name?: string };

/** A slash command as Slack posts it, signed with `secret` (now, unless told). */
function slack(
  workspaceId: string,
  text: string,
  {
    secret = SECRET,
    at = Date.now(),
    team = 'T0001',
    user = 'U2147',
    name = 'ada.l',
  }: SlackOptions = {},
) {
  const timestamp = String(Math.floor(at / 1000));
  const body = new URLSearchParams({
    team_id: team,
    user_id: user,
    user_name: name,
    command: '/robis',
    text,
    // Every request differs, as Slack's do (its trigger id), so none is a replay.
    trigger_id: String(Math.random()),
  }).toString();
  const signature = `v0=${createHmac('sha256', secret).update(`v0:${timestamp}:${body}`).digest('hex')}`;
  const send = () =>
    request(`/chat/slack/${workspaceId}`, {
      method: 'POST',
      payload: body,
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        'x-slack-request-timestamp': timestamp,
        'x-slack-signature': signature,
      },
    });
  return send;
}

const replyOf = async (send: () => ReturnType<typeof request>) => {
  const response = await send();
  expect(response.statusCode).toBe(200);
  return response.json().text as string;
};

type Link = { token: string; code: string };

/** The link and code `/robis link` answered with. */
function linkOf(reply: string): Link {
  const token = /token=([A-Za-z0-9_-]+)/.exec(reply)?.[1] ?? '';
  const code = /type this code: ([A-Z0-9]{6})/.exec(reply)?.[1] ?? '';
  expect(token).toBeTruthy();
  expect(code).toHaveLength(6);
  return { token, code };
}

const askLink = async (workspaceId: string, options?: SlackOptions) =>
  linkOf(await replyOf(slack(workspaceId, 'link', options)));

const confirmLink = (actor: Actor, workspaceId: string, link: Link) =>
  request(`/workspaces/${workspaceId}/chat/link`, { method: 'POST', actor, payload: link });

/** A code that is not this one, of the right shape. */
const wrongCode = (code: string) =>
  code.startsWith('A') ? `B${code.slice(1)}` : `A${code.slice(1)}`;

describe('connecting Slack or Discord', () => {
  test('is for admins, and shows only the last four characters of a key', async () => {
    const { owner, member, workspace, project } = await setUp();
    expect(
      (await connect(member, workspace.id, 'slack', { verifyKey: SECRET, defaultProjectId: null }))
        .statusCode,
    ).toBe(403);
    expect(
      (await connect(owner, workspace.id, 'slack', { verifyKey: 'no', defaultProjectId: null }))
        .statusCode,
    ).toBe(400);
    // Nothing to keep yet, so a key is needed.
    expect(
      (await connect(owner, workspace.id, 'slack', { defaultProjectId: project.id })).statusCode,
    ).toBe(400);
    const made = await connect(owner, workspace.id, 'slack', {
      verifyKey: SECRET,
      defaultProjectId: project.id,
    });
    expect(made.statusCode).toBe(200);
    expect(made.json().bridge).toMatchObject({
      provider: 'slack',
      keyEnding: '8f90',
      defaultProjectId: project.id,
      inboundPath: `/api/chat/slack/${workspace.id}`,
      linkedPeople: 0,
      teamId: null,
    });
    // Changing the board keeps the key.
    const other = await createProject(owner, workspace.id, 'Mobile');
    await connect(owner, workspace.id, 'slack', { defaultProjectId: other.id });
    const settings = await request(`/workspaces/${workspace.id}/chat`, { actor: owner });
    expect(settings.body).not.toContain(SECRET);
    expect(settings.json().bridges[0]).toMatchObject({
      keyEnding: '8f90',
      defaultProjectId: other.id,
    });

    const { db } = await getHarness();
    const trail = await db
      .select({ type: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(eq(auditEvents.workspaceId, workspace.id));
    const connected = trail.find((e) => e.type === 'chat.connected')!;
    expect(JSON.parse(connected.payload)).toEqual({
      app: 'Slack',
      keyChanged: true,
      defaultProjectId: project.id,
    });
    const changed = trail.find((e) => e.type === 'chat.updated')!;
    expect(JSON.parse(changed.payload)).toEqual({
      app: 'Slack',
      keyChanged: false,
      defaultProjectId: other.id,
    });
    expect(trail.some((e) => e.payload.includes(SECRET))).toBe(false);
  });

  test('refuses an archived board for issues filed from there', async () => {
    const { owner, workspace, project } = await setUp();
    const { ownerDb } = await getHarness();
    await ownerDb.update(projects).set({ archived: true }).where(eq(projects.id, project.id));
    const refused = await connect(owner, workspace.id, 'slack', {
      verifyKey: SECRET,
      defaultProjectId: project.id,
    });
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe('board_archived');
  });

  test('a new key forgets the team it was pinned to, and every link waiting', async () => {
    const { owner, workspace, project } = await setUp();
    await connect(owner, workspace.id, 'slack', {
      verifyKey: SECRET,
      defaultProjectId: project.id,
    });
    await askLink(workspace.id);
    const { db } = await getHarness();
    const [pinned] = await db.select().from(chatBridges);
    expect(pinned?.teamId).toBe('T0001');
    expect(await db.select().from(chatLinkRequests)).toHaveLength(1);

    // The same key again is no change.
    await connect(owner, workspace.id, 'slack', {
      verifyKey: SECRET,
      defaultProjectId: project.id,
    });
    expect((await db.select().from(chatBridges))[0]?.teamId).toBe('T0001');
    expect(await db.select().from(chatLinkRequests)).toHaveLength(1);

    const next = 'z9y8x7w6v5u4t3s2r1q0p9o8n7m6l5k4';
    await connect(owner, workspace.id, 'slack', {
      verifyKey: next,
      defaultProjectId: project.id,
    });
    expect((await db.select().from(chatBridges))[0]?.teamId).toBeNull();
    expect(await db.select().from(chatLinkRequests)).toEqual([]);
    const settings = await request(`/workspaces/${workspace.id}/chat`, { actor: owner });
    expect(settings.json().bridges[0].teamId).toBeNull();
  });
});

describe('a command from Slack', () => {
  test('is refused unsigned, wrongly signed, stale or sent twice', async () => {
    const { owner, workspace, project } = await setUp();
    await connect(owner, workspace.id, 'slack', {
      verifyKey: SECRET,
      defaultProjectId: project.id,
    });
    const unsigned = await request(`/chat/slack/${workspace.id}`, {
      method: 'POST',
      payload: 'team_id=T0001&user_id=U2147&text=link',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
    });
    expect(unsigned.statusCode).toBe(401);
    expect((await slack(workspace.id, 'link', { secret: 'x'.repeat(32) })()).statusCode).toBe(401);
    expect((await slack(workspace.id, 'link', { at: Date.now() - 10 * 60_000 })()).statusCode).toBe(
      401,
    );
    // A workspace not connected answers just the same.
    const elsewhere = await createWorkspace(owner, 'Elsewhere');
    expect((await slack(elsewhere.id, 'link')()).statusCode).toBe(401);

    const once = slack(workspace.id, 'help');
    expect((await once()).statusCode).toBe(200);
    expect((await once()).statusCode).toBe(401);
  });

  test('is answered only from the team its first command came from', async () => {
    const { owner, workspace, project } = await setUp();
    await connect(owner, workspace.id, 'slack', {
      verifyKey: SECRET,
      defaultProjectId: project.id,
    });
    expect((await slack(workspace.id, 'help')()).statusCode).toBe(200);
    // Signed by the same app, from another team: the same refusal as anything else.
    expect((await slack(workspace.id, 'help', { team: 'T0002' })()).statusCode).toBe(401);
    expect((await slack(workspace.id, 'link', { team: 'T0002' })()).statusCode).toBe(401);
    expect((await slack(workspace.id, 'help')()).statusCode).toBe(200);
    const settings = await request(`/workspaces/${workspace.id}/chat`, { actor: owner });
    expect(settings.json().bridges[0].teamId).toBe('T0001');
    const { db } = await getHarness();
    expect(await db.select().from(chatLinkRequests)).toEqual([]);
  });

  test('links someone who signs in, then files their issues as them', async () => {
    const { owner, member, workspace, project } = await setUp();
    await connect(owner, workspace.id, 'slack', {
      verifyKey: SECRET,
      defaultProjectId: project.id,
    });

    expect(await replyOf(slack(workspace.id, 'new Fix the menu'))).toContain('/robis link');

    const linkReply = await replyOf(slack(workspace.id, 'link'));
    const link = linkOf(linkReply);
    expect(linkReply).toContain(`/workspaces/${workspace.id}/chat-link?from=slack`);

    // Before confirming, the page shows who asked; nothing is spent by looking.
    const preview = await request(`/workspaces/${workspace.id}/chat/link/preview`, {
      method: 'POST',
      actor: member,
      payload: { token: link.token },
    });
    expect(preview.statusCode).toBe(200);
    expect(preview.json()).toMatchObject({ provider: 'slack', handle: 'ada.l' });
    // Only hashes are kept, and the name only beside the waiting link.
    const { db } = await getHarness();
    const [waiting] = await db.select().from(chatLinkRequests);
    expect(waiting?.handle).toBe('ada.l');
    expect(JSON.stringify(waiting)).not.toContain(link.token);
    expect(JSON.stringify(waiting)).not.toContain(link.code);

    // The link alone is not enough.
    expect(
      (
        await request(`/workspaces/${workspace.id}/chat/link`, {
          method: 'POST',
          actor: member,
          payload: { token: link.token },
        })
      ).statusCode,
    ).toBe(400);
    const linked = await confirmLink(member, workspace.id, {
      token: link.token,
      code: link.code.toLowerCase(),
    });
    expect(linked.statusCode).toBe(200);
    expect(linked.json().provider).toBe('slack');
    // Once only, and the name goes with the link.
    expect((await confirmLink(member, workspace.id, link)).statusCode).toBe(404);
    expect(await db.select().from(chatLinkRequests)).toEqual([]);
    const mine = await request(`/workspaces/${workspace.id}/chat/link`, { actor: member });
    expect(mine.json().linked).toEqual(['slack']);

    const filed = await replyOf(slack(workspace.id, 'new   Fix the <menu> '));
    expect(filed).toContain(`Filed ${project.key}-1 on Web App: Fix the &lt;menu&gt;`);
    const [issue] = await db.select().from(issues).where(eq(issues.workspaceId, workspace.id));
    expect(issue).toMatchObject({
      title: 'Fix the <menu>',
      createdBy: member.id,
      projectId: project.id,
    });
    const [created] = await db
      .select({ actorId: auditEvents.actorId })
      .from(auditEvents)
      .where(
        and(eq(auditEvents.workspaceId, workspace.id), eq(auditEvents.eventType, 'issue.created')),
      );
    expect(created?.actorId).toBe(member.id);

    // A title too long is refused with words, nothing filed.
    expect(await replyOf(slack(workspace.id, `new ${'x'.repeat(201)}`))).toContain(
      '200 characters',
    );

    // The link is theirs: in their copy, and gone when they leave.
    const copy = await request('/me/export', {
      method: 'POST',
      actor: member,
      payload: { password: ACTOR_PASSWORD },
    });
    expect(copy.json().chatLinks).toEqual([
      expect.objectContaining({ app: 'slack', idThere: 'T0001:U2147' }),
    ]);
    expect(
      (await request(`/workspaces/${workspace.id}/members/me`, { method: 'DELETE', actor: member }))
        .statusCode,
    ).toBeLessThan(300);
    expect(await db.select().from(chatIdentities)).toEqual([]);
    expect(await replyOf(slack(workspace.id, 'new Again'))).toContain('/robis link');
  });

  test('from someone whose role cannot file issues is answered plainly', async () => {
    const { owner, workspace, project } = await setUp();
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    await connect(owner, workspace.id, 'slack', {
      verifyKey: SECRET,
      defaultProjectId: project.id,
    });
    const link = await askLink(workspace.id);
    expect((await confirmLink(guest, workspace.id, link)).statusCode).toBe(200);
    expect(await replyOf(slack(workspace.id, 'new Fix it'))).toContain('cannot file issues');
    const { db } = await getHarness();
    expect(await db.select().from(issues).where(eq(issues.workspaceId, workspace.id))).toEqual([]);
  });

  test('disconnecting forgets everyone’s link', async () => {
    const { owner, member, workspace, project } = await setUp();
    await connect(owner, workspace.id, 'slack', {
      verifyKey: SECRET,
      defaultProjectId: project.id,
    });
    const link = await askLink(workspace.id);
    expect((await confirmLink(member, workspace.id, link)).statusCode).toBe(200);
    const gone = await request(`/workspaces/${workspace.id}/chat/slack`, {
      method: 'DELETE',
      actor: owner,
    });
    expect(gone.statusCode).toBe(204);
    const { db } = await getHarness();
    expect(await db.select().from(chatIdentities)).toEqual([]);
    expect((await slack(workspace.id, 'help')()).statusCode).toBe(401);
  });
});

describe('a link from /robis link', () => {
  test('passed on to someone else is no use without its code, and five wrong codes void it', async () => {
    const { owner, member, workspace, project } = await setUp();
    await connect(owner, workspace.id, 'slack', {
      verifyKey: SECRET,
      defaultProjectId: project.id,
    });
    // Someone else in the Slack team sends their own link to the member.
    const theirs = await askLink(workspace.id, { user: 'U6666', name: 'mallory' });
    const { db } = await getHarness();
    for (let left = 4; left >= 1; left--) {
      const wrong = await confirmLink(member, workspace.id, {
        token: theirs.token,
        code: wrongCode(theirs.code),
      });
      expect(wrong.statusCode).toBe(400);
      expect(wrong.json().error).toBe('chat_link_wrong_code');
      const [waiting] = await db.select().from(chatLinkRequests);
      // Each wrong try is kept, even though the request failed.
      expect(waiting?.attempts).toBe(5 - left);
    }
    const fifth = await confirmLink(member, workspace.id, {
      token: theirs.token,
      code: wrongCode(theirs.code),
    });
    expect(fifth.statusCode).toBe(404);
    expect(fifth.json().error).toBe('chat_link_void');
    // Void: even the right code does nothing now, and nothing was linked.
    expect((await confirmLink(member, workspace.id, theirs)).statusCode).toBe(404);
    expect(await db.select().from(chatLinkRequests)).toEqual([]);
    expect(await db.select().from(chatIdentities)).toEqual([]);
  });

  test('never moves an account already linked to another member', async () => {
    const { owner, member, workspace, project } = await setUp();
    await connect(owner, workspace.id, 'slack', {
      verifyKey: SECRET,
      defaultProjectId: project.id,
    });
    expect((await confirmLink(member, workspace.id, await askLink(workspace.id))).statusCode).toBe(
      200,
    );
    const again = await askLink(workspace.id);
    const taken = await confirmLink(owner, workspace.id, again);
    expect(taken.statusCode).toBe(409);
    expect(taken.json().error).toBe('chat_account_linked_elsewhere');
    const { db } = await getHarness();
    const linked = await db.select().from(chatIdentities);
    expect(linked).toEqual([expect.objectContaining({ userId: member.id })]);
    // Once they unlink, the same link works for the other member.
    await request(`/workspaces/${workspace.id}/chat/link/slack`, {
      method: 'DELETE',
      actor: member,
    });
    expect((await confirmLink(owner, workspace.id, again)).statusCode).toBe(200);
    expect(await db.select().from(chatIdentities)).toEqual([
      expect.objectContaining({ userId: owner.id }),
    ]);
  });

  test('confirmed twice at once for the same account links it once, and answers 409', async () => {
    const { owner, member, workspace, project } = await setUp();
    await connect(owner, workspace.id, 'slack', {
      verifyKey: SECRET,
      defaultProjectId: project.id,
    });
    const first = await askLink(workspace.id);
    const second = await askLink(workspace.id);
    const answers = await Promise.all([
      confirmLink(member, workspace.id, first),
      confirmLink(owner, workspace.id, second),
    ]);
    expect(answers.map((a) => a.statusCode).sort()).toEqual([200, 409]);
    const { db } = await getHarness();
    expect(await db.select().from(chatIdentities)).toHaveLength(1);
  });

  test('left unconfirmed is swept by the worker, with the name kept beside it', async () => {
    const { owner, workspace, project } = await setUp();
    await connect(owner, workspace.id, 'slack', {
      verifyKey: SECRET,
      defaultProjectId: project.id,
    });
    await askLink(workspace.id, { user: 'U1' });
    await askLink(workspace.id, { user: 'U2' });
    const { ownerDb, workerDb } = await getHarness();
    await ownerDb
      .update(chatLinkRequests)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(chatLinkRequests.externalId, 'T0001:U1'));
    await pruneExpiredChatLinks(workerDb);
    const left = await ownerDb.select().from(chatLinkRequests);
    expect(left.map((row) => row.externalId)).toEqual(['T0001:U2']);
  });
});

describe('filing from Slack', () => {
  test('asks the same of the member as Robis does, and only on an open board', async () => {
    const { owner, member, workspace, project } = await setUp();
    await connect(owner, workspace.id, 'slack', {
      verifyKey: SECRET,
      defaultProjectId: project.id,
    });
    expect((await confirmLink(member, workspace.id, await askLink(workspace.id))).statusCode).toBe(
      200,
    );
    const { ownerDb } = await getHarness();
    // Terms not agreed to again: refused with the app's own words, nothing filed.
    await ownerDb.update(users).set({ termsVersion: '2000-01-01' }).where(eq(users.id, member.id));
    expect(await replyOf(slack(workspace.id, 'new Fix it'))).toContain('Open Robis first');
    await ownerDb.update(users).set({ termsVersion: TERMS_VERSION }).where(eq(users.id, member.id));
    // An archived board takes nothing new.
    await ownerDb.update(projects).set({ archived: true }).where(eq(projects.id, project.id));
    expect(await replyOf(slack(workspace.id, 'new Fix it'))).toContain('archived');
    expect(await ownerDb.select().from(issues).where(eq(issues.workspaceId, workspace.id))).toEqual(
      [],
    );
    await ownerDb.update(projects).set({ archived: false }).where(eq(projects.id, project.id));
    // Words that came from a person carry no live address back.
    const filed = await replyOf(slack(workspace.id, 'new See https://evil.example'));
    expect(filed).toContain('https://\u200Bevil.example');
  });
});

describe('an interaction from Discord', () => {
  test('answers its ping only when signed by the app’s key', async () => {
    const { owner, workspace } = await setUp();
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
    expect(
      (await connect(owner, workspace.id, 'discord', { verifyKey: raw, defaultProjectId: null }))
        .statusCode,
    ).toBe(200);
    const body = JSON.stringify({ id: '1', type: 1 });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const send = (signature: string) =>
      request(`/chat/discord/${workspace.id}`, {
        method: 'POST',
        payload: body,
        headers: {
          'content-type': 'application/json',
          'x-signature-timestamp': timestamp,
          'x-signature-ed25519': signature,
        },
      });
    expect((await send('00'.repeat(64))).statusCode).toBe(401);
    const signature = sign(null, Buffer.from(timestamp + body), privateKey).toString('hex');
    const pong = await send(signature);
    expect(pong.statusCode).toBe(200);
    expect(pong.json().type).toBe(1);
    // The same request, its signature written in capitals: still a replay.
    expect((await send(signature.toUpperCase())).statusCode).toBe(401);
  });
});

describe('a board’s feed', () => {
  test('takes only Slack’s or Discord’s own webhook, shown by its last four characters', async () => {
    const { owner, member, workspace, project } = await setUp();
    const add = (actor: Actor, url: string) =>
      request(`/workspaces/${workspace.id}/chat/feeds`, {
        method: 'POST',
        actor,
        payload: {
          projectId: project.id,
          provider: 'slack',
          webhookUrl: url,
          events: ['issue_created'],
        },
      });
    expect((await add(member, SLACK_HOOK)).statusCode).toBe(403);
    expect((await add(owner, 'https://evil.example/services/T/B/x')).statusCode).toBe(400);
    expect((await add(owner, 'http://127.0.0.1/hook')).statusCode).toBe(400);
    const made = await add(owner, SLACK_HOOK);
    expect(made.statusCode).toBe(201);
    expect(made.json().feed).toMatchObject({ urlEnding: 'WXYZ', enabled: true });
    const settings = await request(`/workspaces/${workspace.id}/chat`, { actor: owner });
    expect(settings.body).not.toContain('abcdWXYZ');
  });

  test('queues the board’s chosen news and posts it to the webhook, in Slack’s shape', async () => {
    const { owner, workspace, project } = await setUp();
    await request(`/workspaces/${workspace.id}/chat/feeds`, {
      method: 'POST',
      actor: owner,
      payload: {
        projectId: project.id,
        provider: 'slack',
        webhookUrl: SLACK_HOOK,
        events: ['issue_created', 'issue_done'],
      },
    });
    const filed = await request(`/workspaces/${workspace.id}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Fix the menu', description: 'd'.repeat(500) },
    });
    const issue = filed.json().issue as { id: string };
    // Not listened for: a comment.
    await request(`/workspaces/${workspace.id}/issues/${issue.id}/comments`, {
      method: 'POST',
      actor: owner,
      payload: { body: 'A thought' },
    });
    const { ownerDb, workerDb } = await getHarness();
    const queued = await ownerDb.select().from(jobs).where(eq(jobs.kind, CHAT_POST_JOB));
    expect(queued).toHaveLength(1);
    const raw = queued[0]!.payload;
    const payload = typeof raw === 'string' ? JSON.parse(raw) : raw;
    expect(payload.kind).toBe('issue_created');

    const sent: { url: string; body: string }[] = [];
    const handler = chatPostHandler({
      webOrigin: 'https://robis.test',
      refuse: async () => null,
      fetcher: async (url, init) => {
        sent.push({ url, body: String(init.body) });
        return new Response('ok', { status: 200 });
      },
    });
    await handler(payload, { db: workerDb });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.url).toBe(SLACK_HOOK);
    const message = JSON.parse(sent[0]!.body);
    expect(message.text).toBe(
      `Owner filed ${project.key}-1: Fix the menu https://robis.test/workspaces/${workspace.id}/issues/${issue.id}`,
    );
    // The description, cut to two hundred characters.
    expect(message.blocks[1].text.text).toHaveLength(200);
    const [feed] = await ownerDb.select().from(chatFeeds);
    expect(feed?.lastSentAt).not.toBeNull();
    expect(feed?.lastError).toBeNull();

    // An address Slack no longer knows is noted, never retried, and never written down.
    const gone = chatPostHandler({
      webOrigin: 'https://robis.test',
      refuse: async () => null,
      fetcher: async () => new Response('no_service', { status: 404 }),
    });
    await gone(payload, { db: workerDb });
    const [noted] = await ownerDb.select().from(chatFeeds);
    expect(noted?.lastError).toBe('Answered 404');
    // Busy: noted and tried again.
    const busy = chatPostHandler({
      webOrigin: 'https://robis.test',
      refuse: async () => null,
      fetcher: async () => new Response('', { status: 503 }),
    });
    await expect(busy(payload, { db: workerDb })).rejects.toThrow('503');
  });
});
