import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, ideas, ideaVotes, issues } from '@robis/database';
import { IDEA_FOOTER } from '@robis/shared';
import { eq } from 'drizzle-orm';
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
 * A board's public feedback page: an admin turns it on; anyone with the
 * link posts an idea, which files an issue in triage and stays off the page
 * until a member shows it; votes count once per browser token; a linked
 * issue that is done shows the idea as shipped. Every query stays inside
 * the page's own workspace.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type AdminPage = { enabled: boolean; path: string };
type TeamIdea = {
  id: string;
  title: string;
  details: string;
  email: string | null;
  hasEmail: boolean;
  state: string;
  votes: number;
  issue: { id: string; key: string; status: string } | null;
  shipped: boolean;
};
type PublicIdea = { id: string; title: string; votes: number; shipped: boolean };

/** Long enough ago that a person could have filled the form in. */
const longAgo = () => Date.now() - 60_000;
/** A browser's voting token, as the page makes one. */
const voter = (letter: string) => letter.repeat(43);

async function board(name = 'Acme') {
  const owner = await createActor(`${name} owner`);
  const workspace = await createWorkspace(owner, name);
  const project = await createProject(owner, workspace.id, 'Support');
  const ws = `/workspaces/${workspace.id}`;
  const base = `${ws}/projects/${project.id}`;
  const on = await request(base, {
    method: 'PATCH',
    actor: owner,
    payload: { triageEnabled: true },
  });
  expect(on.statusCode).toBe(200);
  return { owner, workspace, project, ws, base };
}

async function turnOn(owner: Actor, base: string) {
  const on = await request(`${base}/feedback-page/enable`, {
    method: 'POST',
    actor: owner,
    payload: {},
  });
  expect(on.statusCode).toBe(200);
  const page = on.json<{ page: AdminPage }>().page;
  return page.path.replace(/^\/f\//, '');
}

const readPage = (token: string) => request(`/public/feedback/${token}`);

const post = (token: string, payload: Record<string, unknown>) =>
  request(`/public/feedback/${token}/ideas`, { method: 'POST', payload });

const vote = (token: string, ideaId: string, payload: { voter: string; vote: boolean }) =>
  request(`/public/feedback/${token}/ideas/${ideaId}/vote`, { method: 'POST', payload });

async function teamIdeas(actor: Actor, base: string) {
  const list = await request(`${base}/feedback-ideas`, { actor });
  expect(list.statusCode).toBe(200);
  return list.json<{ ideas: TeamIdea[] }>().ideas;
}

const change = (actor: Actor, base: string, ideaId: string, payload: Record<string, unknown>) =>
  request(`${base}/feedback-ideas/${ideaId}`, { method: 'PATCH', actor, payload });

/** A page with one idea posted and shown on it. */
async function shownIdea() {
  const setUp = await board();
  const token = await turnOn(setUp.owner, setUp.base);
  expect((await post(token, { title: 'Dark mode', startedAt: longAgo() })).statusCode).toBe(201);
  const [idea] = await teamIdeas(setUp.owner, setUp.base);
  expect((await change(setUp.owner, setUp.base, idea!.id, { state: 'public' })).statusCode).toBe(
    200,
  );
  return { ...setUp, token, idea: idea! };
}

describe('setting up the page', () => {
  test('off until an admin turns it on; a member cannot; a new link ends the old one', async () => {
    const { owner, workspace, base } = await board();
    expect((await request(`${base}/feedback-page`, { actor: owner })).json()).toMatchObject({
      page: null,
      widgetPath: null,
    });
    const member = await createActor('Member');
    await addMember(owner, workspace.id, member, 'MEMBER');
    expect(
      (
        await request(`${base}/feedback-page/enable`, {
          method: 'POST',
          actor: member,
          payload: {},
        })
      ).statusCode,
    ).toBe(403);

    const token = await turnOn(owner, base);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect((await readPage(token)).statusCode).toBe(200);

    const rotated = await request(`${base}/feedback-page/rotate`, {
      method: 'POST',
      actor: owner,
      payload: {},
    });
    const fresh = rotated.json<{ page: AdminPage }>().page.path.replace(/^\/f\//, '');
    expect(fresh).not.toBe(token);
    expect((await readPage(token)).statusCode).toBe(404);
    expect((await readPage(fresh)).statusCode).toBe(200);

    const { ownerDb } = await getHarness();
    const trail = JSON.stringify(await ownerDb.select().from(auditEvents));
    expect(trail).toContain('idea_page.enabled');
    expect(trail).not.toContain(token);
    expect(trail).not.toContain(fresh);
  });

  test('an unknown, malformed, turned-off or triage-off address is the same not found', async () => {
    const { owner, base } = await board();
    const token = await turnOn(owner, base);
    await request(`${base}/feedback-page/disable`, { method: 'POST', actor: owner, payload: {} });
    const answers = [
      await readPage(token),
      await readPage('b'.repeat(43)),
      await readPage('nope'),
      await post(token, { title: 'Hello', startedAt: longAgo() }),
    ];
    for (const answer of answers) {
      expect(answer.statusCode).toBe(404);
      expect(answer.body).toBe(answers[0]!.body);
    }
    await turnOn(owner, base);
    await request(base, { method: 'PATCH', actor: owner, payload: { triageEnabled: false } });
    expect((await readPage(token)).statusCode).toBe(404);
  });
});

describe('posting an idea', () => {
  test('files an issue in triage, keeps the email off it, and waits off the page until shown', async () => {
    const { owner, project, base } = await board();
    const token = await turnOn(owner, base);
    const sent = await post(token, {
      title: '  Dark\nmode ',
      details: 'For late nights.',
      email: 'sam@example.com',
      website: '',
      startedAt: longAgo(),
    });
    expect(sent.statusCode).toBe(201);
    expect(sent.json() as unknown).toEqual({ ok: true });

    const { ownerDb } = await getHarness();
    const [idea] = await ownerDb.select().from(ideas);
    expect(idea).toMatchObject({
      title: 'Dark mode',
      state: 'unreviewed',
      email: 'sam@example.com',
    });
    const [issue] = await ownerDb.select().from(issues).where(eq(issues.id, idea!.issueId!));
    expect(issue).toMatchObject({
      projectId: project.id,
      title: 'Dark mode',
      description: `For late nights.\n\n${IDEA_FOOTER}`,
    });
    expect(issue?.triageEnteredAt).not.toBeNull();
    expect(issue?.description).not.toContain('sam@example.com');
    expect(JSON.stringify(await ownerDb.select().from(auditEvents))).not.toContain('sam@');

    // Not on the page, and no vote reaches it, until a member shows it.
    expect((await readPage(token)).json<{ ideas: PublicIdea[] }>().ideas).toEqual([]);
    expect((await vote(token, idea!.id, { voter: voter('a'), vote: true })).statusCode).toBe(404);

    const inbox = await request(`${base}/triage`, { actor: owner });
    expect(inbox.json().items).toEqual([
      expect.objectContaining({ title: 'Dark mode', idea: { votes: 0, state: 'unreviewed' } }),
    ]);

    expect((await change(owner, base, idea!.id, { state: 'public' })).statusCode).toBe(200);
    const shown = (await readPage(token)).json<{ ideas: PublicIdea[] }>().ideas;
    expect(shown).toEqual([
      expect.objectContaining({ id: idea!.id, title: 'Dark mode', votes: 0 }),
    ]);
    // The public answer carries no address and no issue.
    expect(Object.keys(shown[0]!).sort()).toEqual([
      'createdAt',
      'details',
      'id',
      'shipped',
      'title',
      'votes',
    ]);

    expect((await change(owner, base, idea!.id, { state: 'hidden' })).statusCode).toBe(200);
    expect((await readPage(token)).json<{ ideas: PublicIdea[] }>().ideas).toEqual([]);
  });

  test('the hidden field filled, or sent too soon, is answered the same and nothing is kept', async () => {
    const { owner, base } = await board();
    const token = await turnOn(owner, base);
    const filled = await post(token, {
      title: 'Cheap pills',
      website: 'http://spam.test',
      startedAt: longAgo(),
    });
    const quick = await post(token, { title: 'Cheap pills', startedAt: Date.now() });
    for (const answer of [filled, quick]) {
      expect(answer.statusCode).toBe(201);
      expect(answer.json() as unknown).toEqual({ ok: true });
    }
    const { ownerDb } = await getHarness();
    expect(await ownerDb.select().from(ideas)).toHaveLength(0);
  });

  test('refuses a blank or long title, long details and a bad email', async () => {
    const { owner, base } = await board();
    const token = await turnOn(owner, base);
    for (const payload of [
      { title: '   ' },
      { title: 'x'.repeat(121) },
      { title: 'Hi', details: 'x'.repeat(2001) },
      { title: 'Hi', email: 'nope' },
    ]) {
      expect((await post(token, { ...payload, startedAt: longAgo() })).statusCode).toBe(400);
    }
  });

  test('one network posts a handful in ten minutes, then waits', async () => {
    const { owner, base } = await board();
    const token = await turnOn(owner, base);
    for (let n = 0; n < 5; n++) {
      expect((await post(token, { title: `Idea ${n}`, startedAt: longAgo() })).statusCode).toBe(
        201,
      );
    }
    expect((await post(token, { title: 'One more', startedAt: longAgo() })).statusCode).toBe(429);
  });
});

describe('showing an idea', () => {
  test('words with a web or mail address stay off the page until they are changed', async () => {
    const { owner, base } = await board();
    const token = await turnOn(owner, base);
    await post(token, { title: 'See www.example.com', startedAt: longAgo() });
    const [idea] = await teamIdeas(owner, base);
    const refused = await change(owner, base, idea!.id, { state: 'public' });
    expect(refused.statusCode).toBe(400);
    expect((await readPage(token)).json<{ ideas: PublicIdea[] }>().ideas).toEqual([]);

    const fixed = await change(owner, base, idea!.id, {
      title: 'A better export',
      state: 'public',
    });
    expect(fixed.statusCode).toBe(200);
    expect((await readPage(token)).json<{ ideas: PublicIdea[] }>().ideas).toEqual([
      expect.objectContaining({ title: 'A better export' }),
    ]);
  });

  test('a guest cannot read or show ideas; only admins see the address', async () => {
    const { owner, workspace, base } = await board();
    const token = await turnOn(owner, base);
    await post(token, { title: 'Dark mode', email: 'sam@example.com', startedAt: longAgo() });
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    expect((await request(`${base}/feedback-ideas`, { actor: guest })).statusCode).toBe(403);

    const member = await createActor('Member');
    await addMember(owner, workspace.id, member, 'MEMBER');
    const [seenByMember] = await teamIdeas(member, base);
    expect(seenByMember).toMatchObject({ email: null, hasEmail: true });
    const [seenByOwner] = await teamIdeas(owner, base);
    expect(seenByOwner?.email).toBe('sam@example.com');
  });
});

describe('voting', () => {
  test('one vote per browser token, which can be taken back; only a hash is kept', async () => {
    const { token, idea } = await shownIdea();
    const first = await vote(token, idea.id, { voter: voter('a'), vote: true });
    expect(first.json() as unknown).toEqual({ votes: 1, voted: true });
    const again = await vote(token, idea.id, { voter: voter('a'), vote: true });
    expect(again.json() as unknown).toEqual({ votes: 1, voted: true });
    const other = await vote(token, idea.id, { voter: voter('b'), vote: true });
    expect(other.json() as unknown).toEqual({ votes: 2, voted: true });
    const back = await vote(token, idea.id, { voter: voter('a'), vote: false });
    expect(back.json() as unknown).toEqual({ votes: 1, voted: false });

    const { ownerDb } = await getHarness();
    const kept = await ownerDb.select().from(ideaVotes);
    expect(kept).toHaveLength(1);
    expect(JSON.stringify(kept)).not.toContain(voter('b'));
    expect(JSON.stringify(kept)).not.toContain('127.0.0.1');

    expect((await readPage(token)).json<{ ideas: PublicIdea[] }>().ideas[0]?.votes).toBe(1);
  });

  test('refuses a malformed token, an unknown idea and an idea from another page', async () => {
    const { token, idea } = await shownIdea();
    expect((await vote(token, idea.id, { voter: 'short', vote: true })).statusCode).toBe(400);
    expect(
      (await vote(token, '00000000-0000-4000-8000-000000000000', { voter: voter('a'), vote: true }))
        .statusCode,
    ).toBe(404);
    expect((await vote(token, 'nope', { voter: voter('a'), vote: true })).statusCode).toBe(404);

    const elsewhere = await shownIdea();
    expect(
      (await vote(token, elsewhere.idea.id, { voter: voter('a'), vote: true })).statusCode,
    ).toBe(404);
    expect(
      (await vote(elsewhere.token, idea.id, { voter: voter('a'), vote: true })).statusCode,
    ).toBe(404);
  });
});

describe('linking and shipping', () => {
  test('an idea linked to an issue shows Shipped once that issue is done', async () => {
    const { owner, project, ws, base, token, idea } = await shownIdea();
    const filed = await request(`${base}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Build dark mode' },
    });
    expect(filed.statusCode).toBe(201);
    const issue = filed.json().issue as { id: string; key: string };

    const linked = await change(owner, base, idea.id, { issueKey: issue.key.toLowerCase() });
    expect(linked.statusCode).toBe(200);
    expect(linked.json<{ idea: TeamIdea }>().idea).toMatchObject({
      issue: { id: issue.id, key: issue.key },
      shipped: false,
    });
    expect((await readPage(token)).json<{ ideas: PublicIdea[] }>().ideas[0]?.shipped).toBe(false);

    await request(`${ws}/issues/${issue.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { status: 'DONE' },
    });
    expect((await readPage(token)).json<{ ideas: PublicIdea[] }>().ideas[0]?.shipped).toBe(true);
    const [mine] = await teamIdeas(owner, base);
    expect(mine).toMatchObject({ shipped: true, issue: { status: 'DONE' } });

    expect(
      (await change(owner, base, idea.id, { issueKey: `${project.key}-999` })).statusCode,
    ).toBe(400);
  });

  test('an issue from another workspace cannot be linked, and never shows as shipped', async () => {
    const { owner, base, idea } = await shownIdea();
    const other = await board('Globex');
    const file = (title: string) =>
      request(`${other.base}/issues`, { method: 'POST', actor: other.owner, payload: { title } });
    await file('Their first');
    const theirs = await file('Their work');
    const key = (theirs.json().issue as { key: string }).key;
    // Our board has one issue (the idea's own), so this number exists only in Globex.
    expect(key).toMatch(/-2$/);
    expect((await change(owner, base, idea.id, { issueKey: key })).statusCode).toBe(400);

    // Even a link written straight into the table to another workspace's issue is not followed.
    const { ownerDb } = await getHarness();
    const theirId = (theirs.json().issue as { id: string }).id;
    await ownerDb.update(ideas).set({ issueId: theirId }).where(eq(ideas.id, idea.id));
    await request(`${other.ws}/issues/${theirId}`, {
      method: 'PATCH',
      actor: other.owner,
      payload: { status: 'DONE' },
    });
    const [mine] = await teamIdeas(owner, base);
    expect(mine).toMatchObject({ issue: null, shipped: false });
  });
});

describe('tenant isolation', () => {
  test('one workspace cannot read, change, delete or forget the ideas of another', async () => {
    const { owner, ws, base, idea } = await shownIdea();
    const other = await board('Globex');
    const theirBase = other.base;

    // Their own board's address with our idea's id: not found.
    expect((await change(other.owner, theirBase, idea.id, { state: 'hidden' })).statusCode).toBe(
      404,
    );
    expect(
      (
        await request(`${theirBase}/feedback-ideas/${idea.id}`, {
          method: 'DELETE',
          actor: other.owner,
        })
      ).statusCode,
    ).toBe(404);
    // Our board's address: not their workspace, so not found.
    expect((await request(`${base}/feedback-ideas`, { actor: other.owner })).statusCode).toBe(404);
    expect(await teamIdeas(other.owner, theirBase)).toEqual([]);

    const { ownerDb } = await getHarness();
    await ownerDb.update(ideas).set({ email: 'sam@example.com' }).where(eq(ideas.id, idea.id));
    const forgot = await request(`${other.ws}/feedback-emails/forget`, {
      method: 'POST',
      actor: other.owner,
      payload: { email: 'SAM@example.com' },
    });
    expect(forgot.json() as unknown).toEqual({ cleared: 0 });
    const [still] = await ownerDb.select().from(ideas).where(eq(ideas.id, idea.id));
    expect(still?.email).toBe('sam@example.com');
    expect(still?.state).toBe('public');

    // Our own admin removes it, whatever its case, and the idea stays.
    const ours = await request(`${ws}/feedback-emails/forget`, {
      method: 'POST',
      actor: owner,
      payload: { email: 'SAM@example.com' },
    });
    expect(ours.json() as unknown).toEqual({ cleared: 1 });
    const [after] = await ownerDb.select().from(ideas).where(eq(ideas.id, idea.id));
    expect(after).toMatchObject({ email: null, state: 'public' });
    expect(JSON.stringify(await ownerDb.select().from(auditEvents))).not.toContain('sam@');
  });

  test('deleting an idea takes its votes; its issue stays', async () => {
    const { owner, base, token, idea } = await shownIdea();
    await vote(token, idea.id, { voter: voter('a'), vote: true });
    const gone = await request(`${base}/feedback-ideas/${idea.id}`, {
      method: 'DELETE',
      actor: owner,
    });
    expect(gone.statusCode).toBe(204);
    const { ownerDb } = await getHarness();
    expect(await ownerDb.select().from(ideaVotes)).toHaveLength(0);
    expect(await ownerDb.select().from(issues).where(eq(issues.id, idea.issue!.id))).toHaveLength(
      1,
    );
  });
});
