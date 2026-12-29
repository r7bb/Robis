import { afterAll, afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { createHmac, generateKeyPairSync, type KeyObject, sign } from 'node:crypto';
import {
  auditEvents,
  chatBridges,
  decisionChatSources,
  decisions,
  projects,
  users,
} from '@robis/database';
import { CHAT_DECISION_ACTION, SLACK_DECISION_CALLBACK } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import {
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
 * Recording a decision from a Slack or Discord message (X3), with the
 * database. Done when: the message action proposes a decision as the member
 * the person there linked themselves to, with the message as its source and
 * a link back to it; the reply is seen by them alone and gives the
 * decision's link; and the rules for apps still hold: only signed, only
 * once, only from the pinned team, only for a linked and settled member
 * whose role may propose, never a direct message, and only so many a
 * minute. Slack's answer address is answered by hand: no network.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const SECRET = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
const RESPONSE_URL = 'https://hooks.slack.com/app-actions/T0001/21974584944/yk1S9ndf35Q1flup';

/** What was posted to Slack's answer address; nothing else may be fetched. */
const realFetch = globalThis.fetch;
let posted: { url: string; body: { response_type?: string; text?: string } }[] = [];
beforeEach(() => {
  posted = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (!url.startsWith('https://hooks.slack.com/')) throw new Error(`No network: ${url}`);
    posted.push({ url, body: JSON.parse(String(init?.body ?? '{}')) });
    return new Response('ok', { status: 200 });
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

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

/** A signed Slack request with this form body. */
function signedSlack(workspaceId: string, body: string, { secret = SECRET } = {}) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = `v0=${createHmac('sha256', secret).update(`v0:${timestamp}:${body}`).digest('hex')}`;
  return request(`/chat/slack/${workspaceId}`, {
    method: 'POST',
    payload: body,
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      'x-slack-request-timestamp': timestamp,
      'x-slack-signature': signature,
    },
  });
}

/** `/robis link`, then confirming it as `actor`: the person there is now linked to them. */
async function linkSlack(actor: Actor, workspaceId: string, team = 'T0001') {
  const body = new URLSearchParams({
    team_id: team,
    user_id: 'U2147',
    user_name: 'ada.l',
    command: '/robis',
    text: 'link',
    trigger_id: String(Math.random()),
  }).toString();
  const reply = (await signedSlack(workspaceId, body)).json().text as string;
  const token = /token=([A-Za-z0-9_-]+)/.exec(reply)?.[1] ?? '';
  const code = /type this code: ([A-Z0-9]{6})/.exec(reply)?.[1] ?? '';
  const linked = await request(`/workspaces/${workspaceId}/chat/link`, {
    method: 'POST',
    actor,
    payload: { token, code },
  });
  expect(linked.statusCode).toBe(200);
}

type ShortcutOptions = {
  team?: string;
  channel?: { id: string; name: string };
  ts?: string;
  /** The thread the message is a reply in, as Slack sends it. */
  threadTs?: string;
  text?: string;
  secret?: string;
};

/** Our message shortcut, used on a message, as Slack posts it. */
function shortcutBody({
  team = 'T0001',
  channel = { id: 'C0123', name: 'planning' },
  ts = '1516229207.000133',
  threadTs,
  text = 'We use Postgres\nIt keeps the audit trail in one place.',
}: ShortcutOptions = {}) {
  return new URLSearchParams({
    payload: JSON.stringify({
      type: 'message_action',
      callback_id: SLACK_DECISION_CALLBACK,
      trigger_id: String(Math.random()),
      response_url: RESPONSE_URL,
      team: { id: team, domain: 'robis-team' },
      channel,
      user: { id: 'U2147', username: 'ada.l' },
      message: {
        type: 'message',
        user: 'U9999',
        ts,
        ...(threadTs ? { thread_ts: threadTs } : {}),
        text,
      },
    }),
  }).toString();
}

/** Use the shortcut and wait for the answer Robis posts back to Slack. */
async function shortcut(workspaceId: string, options: ShortcutOptions = {}) {
  const before = posted.length;
  const response = await signedSlack(workspaceId, shortcutBody(options), options);
  if (response.statusCode !== 200) return { status: response.statusCode, text: '' };
  // Slack takes an empty 200; the words go to its answer address.
  expect(response.body).toBe('');
  for (let tries = 0; posted.length === before && tries < 100; tries++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  const answer = posted[before];
  expect(answer?.url).toBe(RESPONSE_URL);
  expect(answer?.body.response_type).toBe('ephemeral');
  return { status: 200, text: answer?.body.text ?? '' };
}

async function decisionsIn(workspaceId: string) {
  const { db } = await getHarness();
  return db.select().from(decisions).where(eq(decisions.workspaceId, workspaceId));
}

describe('recording a decision from Slack', () => {
  test('proposes it as the linked member, with the message as its source and a link back', async () => {
    const { owner, member, workspace, project } = await setUp();
    await connect(owner, workspace.id, 'slack', {
      verifyKey: SECRET,
      defaultProjectId: project.id,
    });

    // Not linked yet: told to link, nothing recorded.
    expect((await shortcut(workspace.id)).text).toContain('/robis link');
    expect(await decisionsIn(workspace.id)).toEqual([]);

    await linkSlack(member, workspace.id);
    const answer = await shortcut(workspace.id);
    const [made] = await decisionsIn(workspace.id);
    expect(made).toMatchObject({
      title: 'We use Postgres',
      statement: 'We use Postgres\nIt keeps the audit trail in one place.',
      status: 'proposed',
      proposedById: member.id,
      projectId: project.id,
    });
    expect(answer.text).toContain('Recorded DEC-1 as a proposed decision: We use Postgres');
    expect(answer.text).toContain(`/workspaces/${workspace.id}/decisions/${made!.id}`);

    // Where it came from: the app, the ids there and the link back; never who wrote it.
    const { db } = await getHarness();
    const [source] = await db.select().from(decisionChatSources);
    expect(source).toMatchObject({
      decisionId: made!.id,
      workspaceId: workspace.id,
      provider: 'slack',
      teamId: 'T0001',
      channelId: 'C0123',
      messageId: '1516229207.000133',
      link: 'https://robis-team.slack.com/archives/C0123/p1516229207000133',
    });
    expect(JSON.stringify(source)).not.toContain('U9999');
    expect(JSON.stringify(source)).not.toContain('U2147');

    // The decision page shows it as a link back, to anyone who reads the decision.
    const page = await request(`/workspaces/${workspace.id}/decisions/${made!.id}`, {
      actor: owner,
    });
    expect(page.statusCode).toBe(200);
    expect(page.json().chatSource).toEqual({
      provider: 'slack',
      link: 'https://robis-team.slack.com/archives/C0123/p1516229207000133',
    });

    // In the trail as the member, as filing an issue from there is.
    const trail = await db
      .select({
        type: auditEvents.eventType,
        actorId: auditEvents.actorId,
        payload: auditEvents.payload,
      })
      .from(auditEvents)
      .where(and(eq(auditEvents.workspaceId, workspace.id), eq(auditEvents.entityId, made!.id)));
    expect(trail.map((e) => e.type).sort()).toEqual(['decision.proposed', 'decision.source_added']);
    expect(trail.every((e) => e.actorId === member.id)).toBe(true);
    const added = trail.find((e) => e.type === 'decision.source_added')!;
    expect(JSON.parse(added.payload)).toEqual({ number: 1, key: 'DEC-1', kind: 'slack_message' });

    // The same message again: the decision already made, nothing new.
    const again = await shortcut(workspace.id);
    expect(again.text).toContain('already recorded as DEC-1');
    expect(await decisionsIn(workspace.id)).toHaveLength(1);
  });

  test('from a reply in a thread links back into the thread, kept and shown as it was built', async () => {
    const { owner, member, workspace, project } = await setUp();
    await connect(owner, workspace.id, 'slack', {
      verifyKey: SECRET,
      defaultProjectId: project.id,
    });
    await linkSlack(member, workspace.id);
    await shortcut(workspace.id, { ts: '1516229300.000200', threadTs: '1516229207.000133' });
    const [made] = await decisionsIn(workspace.id);
    const link =
      'https://robis-team.slack.com/archives/C0123/p1516229300000200?thread_ts=1516229207.000133&cid=C0123';
    const { db } = await getHarness();
    const [source] = await db.select().from(decisionChatSources);
    expect(source).toMatchObject({ decisionId: made!.id, messageId: '1516229300.000200', link });
    const page = await request(`/workspaces/${workspace.id}/decisions/${made!.id}`, {
      actor: owner,
    });
    expect(page.json().chatSource).toEqual({ provider: 'slack', link });
  });

  test('is refused unsigned, or from another team, as every command is', async () => {
    const { owner, member, workspace, project } = await setUp();
    await connect(owner, workspace.id, 'slack', {
      verifyKey: SECRET,
      defaultProjectId: project.id,
    });
    await linkSlack(member, workspace.id);
    expect((await shortcut(workspace.id, { secret: 'b'.repeat(32) })).status).toBe(401);
    expect((await shortcut(workspace.id, { team: 'T0002' })).status).toBe(401);
    expect(await decisionsIn(workspace.id)).toEqual([]);
    expect(posted).toHaveLength(0);
  });

  test('never records a direct message, nor one with no words', async () => {
    const { owner, member, workspace, project } = await setUp();
    await connect(owner, workspace.id, 'slack', {
      verifyKey: SECRET,
      defaultProjectId: project.id,
    });
    await linkSlack(member, workspace.id);
    const direct = await shortcut(workspace.id, {
      channel: { id: 'D0LFFBKLZ', name: 'directmessage' },
    });
    expect(direct.text).toContain('never records a decision from a direct message');
    const blank = await shortcut(workspace.id, { text: '  ', ts: '1516229207.000134' });
    expect(blank.text).toContain('no words');
    expect(await decisionsIn(workspace.id)).toEqual([]);
  });

  test('asks the same of the member as filing an issue does', async () => {
    const { owner, workspace, project } = await setUp();
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    await connect(owner, workspace.id, 'slack', {
      verifyKey: SECRET,
      defaultProjectId: project.id,
    });
    await linkSlack(guest, workspace.id);
    expect((await shortcut(workspace.id)).text).toContain('cannot propose decisions');

    const { ownerDb } = await getHarness();
    await ownerDb.update(users).set({ termsVersion: '2000-01-01' }).where(eq(users.id, guest.id));
    expect((await shortcut(workspace.id, { ts: '1516229207.000135' })).text).toContain(
      'Open Robis first',
    );
    expect(await decisionsIn(workspace.id)).toEqual([]);
  });

  test('is about the workspace when no open board is chosen, and words from people stay unlinked', async () => {
    const { owner, member, workspace, project } = await setUp();
    await connect(owner, workspace.id, 'slack', {
      verifyKey: SECRET,
      defaultProjectId: project.id,
    });
    await linkSlack(member, workspace.id);
    const { ownerDb } = await getHarness();
    await ownerDb.update(projects).set({ archived: true }).where(eq(projects.id, project.id));
    const answer = await shortcut(workspace.id, { text: 'Move to https://evil.example <@U1>' });
    expect(answer.text).toContain('https://\u200Bevil.example');
    const [made] = await decisionsIn(workspace.id);
    expect(made).toMatchObject({
      projectId: null,
      title: 'Move to https://evil.example @someone',
    });
  });

  test('only so many a minute, per member', async () => {
    const { owner, member, workspace } = await setUp();
    await connect(owner, workspace.id, 'slack', { verifyKey: SECRET, defaultProjectId: null });
    await linkSlack(member, workspace.id);
    for (let i = 0; i < 10; i++) {
      const ts = `15162292${String(i).padStart(2, '0')}.000001`;
      expect((await shortcut(workspace.id, { ts })).text).toContain('Recorded');
    }
    expect((await shortcut(workspace.id, { ts: '1516229299.000001' })).text).toContain(
      'a lot of decisions',
    );
    expect(await decisionsIn(workspace.id)).toHaveLength(10);
  });
});

/** A signed Discord interaction. */
function signedDiscord(workspaceId: string, privateKey: KeyObject, interaction: object) {
  const body = JSON.stringify(interaction);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = sign(null, Buffer.from(timestamp + body), privateKey).toString('hex');
  return request(`/chat/discord/${workspaceId}`, {
    method: 'POST',
    payload: body,
    headers: {
      'content-type': 'application/json',
      'x-signature-timestamp': timestamp,
      'x-signature-ed25519': signature,
    },
  });
}

const GUILD = '772904309264089089';
const DISCORD_USER = '167348773423415296';

function discordLink(guild: string | null) {
  return {
    id: String(Math.random()),
    type: 2,
    ...(guild ? { guild_id: guild, member: { user: { id: DISCORD_USER, username: 'ian' } } } : {}),
    ...(guild ? {} : { user: { id: DISCORD_USER, username: 'ian' } }),
    data: { type: 1, name: 'robis', options: [{ type: 1, name: 'link' }] },
  };
}

function discordRecord(guild: string | null, messageId = '867793854505943041') {
  return {
    ...discordLink(guild),
    channel_id: '772908445358620702',
    data: {
      type: 3,
      name: CHAT_DECISION_ACTION,
      target_id: messageId,
      resolved: {
        messages: {
          [messageId]: {
            id: messageId,
            channel_id: '772908445358620702',
            author: { id: '1', username: 'someone' },
            content: 'Ship on Fridays\nOnly with a rollback ready.',
          },
        },
      },
    },
  };
}

describe('recording a decision from Discord', () => {
  test('proposes it as the linked member and answers them alone with its link', async () => {
    const { owner, member, workspace, project } = await setUp();
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
    await connect(owner, workspace.id, 'discord', { verifyKey: raw, defaultProjectId: project.id });

    const linkReply = (await signedDiscord(workspace.id, privateKey, discordLink(GUILD))).json();
    const content = linkReply.data.content as string;
    const token = /token=([A-Za-z0-9_-]+)/.exec(content)?.[1] ?? '';
    const code = /type this code: ([A-Z0-9]{6})/.exec(content)?.[1] ?? '';
    expect(
      (
        await request(`/workspaces/${workspace.id}/chat/link`, {
          method: 'POST',
          actor: member,
          payload: { token, code },
        })
      ).statusCode,
    ).toBe(200);

    const answer = await signedDiscord(workspace.id, privateKey, discordRecord(GUILD));
    expect(answer.statusCode).toBe(200);
    const [made] = await decisionsIn(workspace.id);
    expect(made).toMatchObject({
      title: 'Ship on Fridays',
      status: 'proposed',
      proposedById: member.id,
      projectId: project.id,
    });
    expect(answer.json()).toMatchObject({
      type: 4,
      data: { flags: 64, allowed_mentions: { parse: [] } },
    });
    expect(answer.json().data.content).toContain(
      `/workspaces/${workspace.id}/decisions/${made!.id}`,
    );
    const page = await request(`/workspaces/${workspace.id}/decisions/${made!.id}`, {
      actor: member,
    });
    expect(page.json().chatSource).toEqual({
      provider: 'discord',
      link: `https://discord.com/channels/${GUILD}/772908445358620702/867793854505943041`,
    });

    // A direct message names no server: refused, nothing recorded.
    const direct = await signedDiscord(workspace.id, privateKey, discordRecord(null, '1'));
    expect(direct.json().data.content).toContain('never records a decision from a direct message');
    // Another server: the same refusal as any command from there.
    expect(
      (await signedDiscord(workspace.id, privateKey, discordRecord('999', '2'))).statusCode,
    ).toBe(401);
    expect(await decisionsIn(workspace.id)).toHaveLength(1);

    // The pin still holds the first server.
    const { db } = await getHarness();
    const [bridge] = await db
      .select({ teamId: chatBridges.teamId })
      .from(chatBridges)
      .where(eq(chatBridges.workspaceId, workspace.id));
    expect(bridge?.teamId).toBe(GUILD);
  });
});

describe('a decision made in Robis', () => {
  test('has no chat source', async () => {
    const { owner, workspace } = await setUp();
    const made = await request(`/workspaces/${workspace.id}/decisions`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Plain', statement: 'Made here.' },
    });
    expect(made.statusCode).toBe(201);
    expect(made.json().chatSource).toBeNull();
  });
});
