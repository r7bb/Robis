import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { jobs, messages, SCHEDULED_MESSAGE_JOB, scheduledMessages } from '@robis/database';
import { SCHEDULED_PER_USER } from '@robis/shared';
import { handlers } from '@robis/worker/handlers';
import { Runner } from '@robis/worker/runner';
import { eq } from 'drizzle-orm';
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

beforeEach(resetDatabase);
afterAll(closeHarness);

type Scheduled = { id: string; channelId: string; body: string; sendAt: string };

const MINUTE = 60_000;
const ahead = (ms: number) => new Date(Date.now() + ms).toISOString();

/** A room, its owner, and a member who schedules messages there. */
async function setup() {
  const owner = await createActor('Owner');
  const member = await createActor('Member');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, member, 'MEMBER');
  const base = `/workspaces/${workspace.id}`;
  const channel = (
    await request(`${base}/channels`, { method: 'POST', actor: owner, payload: { name: 'team' } })
  ).json().channel as { id: string };
  const schedule = (actor: Actor, body: string, sendAt: string) =>
    request(`${base}/channels/${channel.id}/scheduled`, {
      method: 'POST',
      actor,
      payload: { body, sendAt },
    });
  return { owner, member, workspace, base, channel, schedule };
}

const mine = async (actor: Actor, base: string) =>
  ((await request(`${base}/scheduled`, { actor })).json() as { scheduled: Scheduled[] }).scheduled;

const roomBodies = async (actor: Actor, base: string, channelId: string) =>
  (
    (await request(`${base}/channels/${channelId}/messages`, { actor })).json() as {
      messages: { body: string; authorName: string }[];
    }
  ).messages;

/** Time passes: the message and its job are due now. */
async function arrive(scheduledId: string) {
  const { ownerDb } = await getHarness();
  const past = new Date(Date.now() - 1000);
  await ownerDb
    .update(scheduledMessages)
    .set({ sendAt: past })
    .where(eq(scheduledMessages.id, scheduledId));
  await ownerDb.update(jobs).set({ runAt: past }).where(eq(jobs.kind, SCHEDULED_MESSAGE_JOB));
}

/** Run the worker, as the worker's own database role, until it is idle. */
async function work() {
  const { workerDb: db } = await getHarness();
  const runner = new Runner({ db, handlers, kinds: [SCHEDULED_MESSAGE_JOB] });
  for (let i = 0; i < 10; i++) if ((await runner.tick()).claimed === 0) break;
}

describe('scheduled messages', () => {
  test('written now, seen only by its author, and posted by the worker at its time', async () => {
    const { owner, member, base, channel, schedule } = await setup();
    const made = await schedule(member, 'Standup notes are up', ahead(60 * MINUTE));
    expect(made.statusCode).toBe(200);
    const { scheduled } = made.json() as { scheduled: Scheduled };

    expect((await mine(member, base)).map((s) => s.body)).toEqual(['Standup notes are up']);
    expect(await mine(owner, base)).toEqual([]);
    expect(await roomBodies(owner, base, channel.id)).toEqual([]);

    // Not yet: the worker leaves it be.
    await work();
    expect(await roomBodies(owner, base, channel.id)).toEqual([]);

    await arrive(scheduled.id);
    await work();
    const room = await roomBodies(owner, base, channel.id);
    expect(room.map((m) => [m.body, m.authorName])).toEqual([['Standup notes are up', 'Member']]);
    expect(await mine(member, base)).toEqual([]);

    // A job run again finds nothing to send: one message, never two.
    await arrive(scheduled.id);
    await work();
    expect(await roomBodies(owner, base, channel.id)).toHaveLength(1);
  });

  test('cancelled, it is never sent', async () => {
    const { owner, member, base, channel, schedule } = await setup();
    const { scheduled } = (await schedule(member, 'Never mind', ahead(60 * MINUTE))).json() as {
      scheduled: Scheduled;
    };
    const cancelled = await request(`${base}/scheduled/${scheduled.id}`, {
      method: 'DELETE',
      actor: member,
    });
    expect(cancelled.statusCode).toBe(200);
    await work();
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(jobs)
      .set({ runAt: new Date(Date.now() - 1000) })
      .where(eq(jobs.kind, SCHEDULED_MESSAGE_JOB));
    await work();
    expect(await roomBodies(owner, base, channel.id)).toEqual([]);
  });

  test('Send now posts it at once; the timer later finds nothing', async () => {
    const { owner, member, base, channel, schedule } = await setup();
    const { scheduled } = (
      await schedule(member, 'Going out early', ahead(60 * MINUTE))
    ).json() as {
      scheduled: Scheduled;
    };
    const sent = await request(`${base}/scheduled/${scheduled.id}/send`, {
      method: 'POST',
      actor: member,
    });
    expect(sent.statusCode).toBe(200);
    expect((await roomBodies(owner, base, channel.id)).map((m) => m.body)).toEqual([
      'Going out early',
    ]);
    await arrive(scheduled.id);
    await work();
    expect(await roomBodies(owner, base, channel.id)).toHaveLength(1);
  });

  test('someone else’s scheduled message cannot be cancelled or sent', async () => {
    const { owner, member, base, schedule } = await setup();
    const { scheduled } = (await schedule(member, 'Mine', ahead(60 * MINUTE))).json() as {
      scheduled: Scheduled;
    };
    expect(
      (await request(`${base}/scheduled/${scheduled.id}`, { method: 'DELETE', actor: owner }))
        .statusCode,
    ).toBe(404);
    expect(
      (await request(`${base}/scheduled/${scheduled.id}/send`, { method: 'POST', actor: owner }))
        .statusCode,
    ).toBe(404);
    expect(await mine(member, base)).toHaveLength(1);
  });

  test('its author gone from the workspace by then, it is dropped, not posted', async () => {
    const { owner, member, workspace, base, channel, schedule } = await setup();
    const { scheduled } = (await schedule(member, 'Too late', ahead(60 * MINUTE))).json() as {
      scheduled: Scheduled;
    };
    await request(`/workspaces/${workspace.id}/members/${member.id}`, {
      method: 'DELETE',
      actor: owner,
    });
    await arrive(scheduled.id);
    await work();
    expect(await roomBodies(owner, base, channel.id)).toEqual([]);
    const { ownerDb } = await getHarness();
    expect(await ownerDb.select().from(messages)).toEqual([]);
  });

  test('refused: under a minute away, over 60 days, empty, an unknown room', async () => {
    const { member, base, schedule } = await setup();
    expect((await schedule(member, 'Soon', ahead(10_000))).statusCode).toBe(400);
    expect((await schedule(member, 'Far', ahead(61 * 24 * 60 * MINUTE))).statusCode).toBe(400);
    expect((await schedule(member, '   ', ahead(60 * MINUTE))).statusCode).toBe(400);
    const unknown = await request(
      `${base}/channels/00000000-0000-4000-8000-000000000000/scheduled`,
      {
        method: 'POST',
        actor: member,
        payload: { body: 'Hello', sendAt: ahead(60 * MINUTE) },
      },
    );
    expect(unknown.statusCode).toBe(404);
  });

  test(`at most ${SCHEDULED_PER_USER} waiting at once`, async () => {
    const { member, schedule } = await setup();
    for (let n = 0; n < SCHEDULED_PER_USER; n++) {
      expect((await schedule(member, `Note ${n}`, ahead((n + 2) * MINUTE))).statusCode).toBe(200);
    }
    expect((await schedule(member, 'One more', ahead(90 * MINUTE))).statusCode).toBe(400);
  });
});
