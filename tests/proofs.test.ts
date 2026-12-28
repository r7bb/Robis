import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { createPublicKey, verify } from 'node:crypto';
import { buildApp } from '@robis/api/app';
import { loadEnv } from '@robis/api/env';
import { proofKeysFrom, signProofText } from '@robis/api/proof-signing';
import { auditEvents, publishedProofs, users, workspaceMembers, workspaces } from '@robis/database';
import { TERMS_VERSION } from '@robis/shared';
import { and, eq, isNull } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  knownBrowser,
  request,
  resetDatabase,
  TEST_PROOF_RETIRED_SEED,
  TEST_PROOF_SIGNING_KEY,
  TEST_URL,
} from './harness.ts';

/**
 * Proof of work pages: a person publishes a signed summary of their own
 * contribution record for one workspace. Done when: only they can publish
 * or take it down, a sandbox never can; the public page gives the summary
 * stored when it was published (counts, never titles), answers 410 once
 * taken down and 404 for any other address; anyone can check its file
 * with the listed keys, a retired key included; and leaving, deleting the
 * account or removing the workspace takes it with them.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const TODAY = new Date().toISOString().slice(0, 10);
const PERIOD = { from: TODAY, to: TODAY, timeZone: 'UTC' };
const SECRET_TITLE = 'Client Falcon pricing rework';

type Page = { slug: string; path: string; from: string; to: string; listed: boolean };

async function setUp() {
  const owner = await createActor('Olive');
  const ada = await createActor('Ada');
  const guest = await createActor('Gus');
  const workspace = await createWorkspace(owner, 'Course team 4');
  await addMember(owner, workspace.id, ada, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const project = await createProject(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  return { owner, ada, guest, workspace, project, ws };
}

async function fileIssue(actor: Actor, ws: string, projectId: string, title: string) {
  const made = await request(`${ws}/projects/${projectId}/issues`, {
    method: 'POST',
    actor,
    payload: { title },
  });
  expect(made.statusCode).toBe(201);
  return made.json().issue.id as string;
}

async function publish(actor: Actor, ws: string, extra: Record<string, unknown> = {}) {
  return request(`${ws}/proof`, { method: 'POST', actor, payload: { ...PERIOD, ...extra } });
}

async function published(actor: Actor, ws: string, extra: Record<string, unknown> = {}) {
  const response = await publish(actor, ws, extra);
  expect(response.statusCode).toBe(201);
  return response.json().page as Page;
}

const readPage = (slug: string) => request(`/public/proofs/${slug}`);

const check = (file: unknown) =>
  request('/public/proofs/check', { method: 'POST', payload: { file } });

/** What a check answered, as JSON. */
const answerOf = async (file: unknown): Promise<unknown> => (await check(file)).json();

describe('publishing', () => {
  test('nothing is up until you publish, and this server can sign', async () => {
    const { ada, ws } = await setUp();
    const mine = await request(`${ws}/proof`, { actor: ada });
    expect(mine.statusCode).toBe(200);
    expect(mine.json() as unknown).toEqual({ page: null, signing: true, allowed: true });
  });

  test('the page gives your name, the workspace, the period and counts, never a title', async () => {
    const { ada, ws, project } = await setUp();
    await fileIssue(ada, ws, project.id, SECRET_TITLE);
    await fileIssue(ada, ws, project.id, 'Another private title');
    const page = await published(ada, ws);
    expect(page.path).toBe(`/proof/${page.slug}`);
    expect(page.slug).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(page.slug).not.toContain(ada.id);
    expect(page.listed).toBe(false);

    const read = await readPage(page.slug);
    expect(read.statusCode).toBe(200);
    expect(read.body).not.toContain(SECRET_TITLE);
    expect(read.body).not.toContain('Another private title');
    expect(read.body).not.toContain('Olive');
    const { summary, file, listed } = read.json();
    expect(listed).toBe(false);
    expect(summary.person).toEqual({ name: 'Ada', username: ada.username });
    expect(summary.workspace).toEqual({ name: 'Course team 4', members: 2 });
    expect(summary.period).toEqual({ from: TODAY, to: TODAY, timeZone: 'UTC' });
    expect(summary.issuer).toBe('http://localhost:3000');
    const filed = summary.categories.find((c: { category: string }) => c.category === 'filed');
    expect(filed).toEqual({ category: 'filed', count: 2, minutes: null, source: 'audit_trail' });
    const documents = summary.categories.find(
      (c: { category: string }) => c.category === 'documents',
    );
    expect(documents.source).toBe('editable');
    expect(file.signature.algorithm).toBe('Ed25519');
    expect(JSON.parse(file.summary)).toEqual(summary);
    expect(file.keys).toBe('http://localhost:3000/.well-known/robis-proof-keys.json');
  });

  test('the page is what was stored, not worked out again: later work never shows', async () => {
    const { ada, ws, project } = await setUp();
    await fileIssue(ada, ws, project.id, 'First');
    const page = await published(ada, ws);
    const before = (await readPage(page.slug)).json();
    await fileIssue(ada, ws, project.id, 'Second');
    await fileIssue(ada, ws, project.id, 'Third');
    const after = (await readPage(page.slug)).json();
    expect(after).toEqual(before);
  });

  test('search engines are kept away unless you tick the box', async () => {
    const { ada, ws } = await setUp();
    const page = await published(ada, ws, { listed: true });
    expect(page.listed).toBe(true);
    expect((await readPage(page.slug)).json().listed).toBe(true);
  });

  test('publishing again replaces the page, at a new address', async () => {
    const { ada, ws, workspace } = await setUp();
    const first = await published(ada, ws);
    const second = await published(ada, ws);
    expect(second.slug).not.toBe(first.slug);
    expect((await readPage(first.slug)).statusCode).toBe(410);
    expect((await readPage(second.slug)).statusCode).toBe(200);
    const { db } = await getHarness();
    const rows = await db
      .select()
      .from(publishedProofs)
      .where(eq(publishedProofs.workspaceId, workspace.id));
    expect(rows.filter((row) => row.unpublishedAt === null)).toHaveLength(1);
  });

  test('without a signing key, publishing is off and says so', async () => {
    const { ada, ws } = await setUp();
    const { db } = await getHarness();
    const env = loadEnv({
      DATABASE_URL: TEST_URL,
      NODE_ENV: 'test',
      WEB_ORIGIN: 'http://localhost:3000',
    } as NodeJS.ProcessEnv);
    const app = buildApp({ db, env, signupFloorMs: 0 });
    await app.ready();
    try {
      const headers = { cookie: `${ada.cookie}; ${knownBrowser(ada.email)}` };
      const mine = await app.inject({ method: 'GET', url: `${ws}/proof`, headers });
      expect(mine.json() as unknown).toEqual({ page: null, signing: false, allowed: true });
      const refused = await app.inject({
        method: 'POST',
        url: `${ws}/proof`,
        headers,
        payload: PERIOD,
      });
      expect(refused.statusCode).toBe(503);
      expect(refused.json().error).toBe('proof_signing_off');
    } finally {
      await app.close();
    }
  });

  test('a bad period or zone is refused, saying why', async () => {
    const { ada, ws } = await setUp();
    const backwards = await publish(ada, ws, { from: '2026-12-02', to: '2026-12-01' });
    expect(backwards.statusCode).toBe(400);
    expect(backwards.json().error).toBe('bad_period');
    const zone = await publish(ada, ws, { timeZone: 'Mars/Olympus' });
    expect(zone.json().error).toBe('bad_time_zone');
  });

  test('the trail says a page was published and taken down, never its address', async () => {
    const { ada, ws, workspace } = await setUp();
    const page = await published(ada, ws);
    await request(`${ws}/proof`, { method: 'DELETE', actor: ada });
    const { db } = await getHarness();
    const events = await db
      .select({ eventType: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(and(eq(auditEvents.workspaceId, workspace.id), eq(auditEvents.entityId, ada.id)));
    const kinds = events.map((event) => event.eventType);
    expect(kinds).toContain('proof.published');
    expect(kinds).toContain('proof.unpublished');
    for (const event of events) expect(event.payload).not.toContain(page.slug);
  });
});

describe('who may publish', () => {
  test('a guest, a stranger and an unconfirmed address may not', async () => {
    const { guest, ws, owner, workspace } = await setUp();
    expect((await publish(guest, ws)).statusCode).toBe(403);
    const stranger = await createActor('Stan');
    expect([403, 404]).toContain((await publish(stranger, ws)).statusCode);
    const fresh = await createActor('Fay');
    await addMember(owner, workspace.id, fresh, 'MEMBER');
    // Joining confirms an address; one changed since is unconfirmed again.
    const { ownerDb } = await getHarness();
    await ownerDb.update(users).set({ emailVerifiedAt: null }).where(eq(users.id, fresh.id));
    const refused = await publish(fresh, ws);
    expect(refused.statusCode).toBe(403);
    expect(refused.json().message).toContain('Confirm your email');
  });

  test('a sandbox may not publish', async () => {
    const { app } = await getHarness();
    const started = await app.inject({
      method: 'POST',
      url: '/auth/sandbox',
      payload: { ageConfirmed: true, termsVersion: TERMS_VERSION, timeZone: 'Europe/London' },
    });
    expect(started.statusCode).toBe(201);
    const setCookie = started.headers['set-cookie'];
    const cookie = (Array.isArray(setCookie) ? setCookie[0] : setCookie)!.split(';')[0]!;
    const refused = await app.inject({
      method: 'POST',
      url: `/workspaces/${started.json().workspaceId}/proof`,
      headers: { cookie },
      payload: PERIOD,
    });
    expect(refused.statusCode).toBe(403);
    expect(refused.json().error).toBe('sandbox_refused');
  });

  test('a page is one workspace’s alone: another workspace neither sees nor ends it', async () => {
    const { ada, ws, project } = await setUp();
    const other = await createWorkspace(ada, 'Side project');
    const otherProject = await createProject(ada, other.id);
    const otherWs = `/workspaces/${other.id}`;
    await fileIssue(ada, otherWs, otherProject.id, 'Elsewhere one');
    await fileIssue(ada, otherWs, otherProject.id, 'Elsewhere two');
    await fileIssue(ada, ws, project.id, 'Here');
    const page = await published(ada, ws);

    expect((await request(`${otherWs}/proof`, { actor: ada })).json().page).toBeNull();
    expect((await request(`${otherWs}/proof`, { method: 'DELETE', actor: ada })).statusCode).toBe(
      404,
    );
    const { summary } = (await readPage(page.slug)).json();
    expect(summary.workspace.name).toBe('Course team 4');
    const filed = summary.categories.find((c: { category: string }) => c.category === 'filed');
    expect(filed.count).toBe(1);
  });

  test('only you take your page down; a teammate cannot', async () => {
    const { ada, owner, ws } = await setUp();
    const page = await published(ada, ws);
    expect((await request(`${ws}/proof`, { method: 'DELETE', actor: owner })).statusCode).toBe(404);
    expect((await readPage(page.slug)).statusCode).toBe(200);
  });
});

describe('the public page', () => {
  test('taken down, it answers 410 Gone, noindex, and the summary is deleted', async () => {
    const { ada, ws } = await setUp();
    const page = await published(ada, ws);
    const down = await request(`${ws}/proof`, { method: 'DELETE', actor: ada });
    expect(down.statusCode).toBe(204);
    const gone = await readPage(page.slug);
    expect(gone.statusCode).toBe(410);
    expect(gone.headers['x-robots-tag']).toBe('noindex, nofollow');
    expect(gone.body).not.toContain('Ada');
    const { db } = await getHarness();
    const [row] = await db
      .select()
      .from(publishedProofs)
      .where(eq(publishedProofs.slug, page.slug));
    expect(row?.summary).toBeNull();
    expect(row?.signature).toBeNull();
    expect((await request(`${ws}/proof`, { actor: ada })).json().page).toBeNull();
    expect((await request(`${ws}/proof`, { method: 'DELETE', actor: ada })).statusCode).toBe(404);
  });

  test('any address that never was a page is not found, malformed or not', async () => {
    for (const slug of ['AAAAAAAAAAAAAAAAAAAAAA', 'short', '..%2F..%2Fetc']) {
      const response = await readPage(slug);
      expect(response.statusCode).toBe(404);
      expect(response.headers['x-robots-tag']).toBe('noindex, nofollow');
    }
  });

  test('it is never cached by others, and sends no referrer on', async () => {
    const { ada, ws } = await setUp();
    const page = await published(ada, ws);
    const read = await readPage(page.slug);
    expect(read.headers['cache-control']).toBe('no-store');
    expect(read.headers['referrer-policy']).toBe('no-referrer');
  });
});

describe('checking a file', () => {
  test('the key list names the current key and the retired one, with PEMs', async () => {
    const response = await request('/public/proof-keys');
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('public, max-age=300');
    const doc = response.json();
    const current = proofKeysFrom(TEST_PROOF_SIGNING_KEY, '').signer!.keyId;
    const retired = proofKeysFrom(TEST_PROOF_RETIRED_SEED, '').signer!.keyId;
    expect(doc.issuer).toBe('http://localhost:3000');
    expect(
      doc.keys.map((key: { keyId: string; current: boolean }) => [key.keyId, key.current]),
    ).toEqual([
      [current, true],
      [retired, false],
    ]);
  });

  test('a page’s file checks, here and with node:crypto and the listed key alone', async () => {
    const { ada, ws } = await setUp();
    const page = await published(ada, ws);
    const { file, summary } = (await readPage(page.slug)).json();
    const checked = await check(file);
    expect(checked.statusCode).toBe(200);
    expect(checked.json() as unknown).toEqual({ ok: true, keyId: file.signature.keyId, summary });

    const keys = (await request('/public/proof-keys')).json().keys as {
      keyId: string;
      publicKeyPem: string;
    }[];
    const key = keys.find((found) => found.keyId === file.signature.keyId)!;
    const ok = verify(
      null,
      Buffer.from(file.summary, 'utf8'),
      createPublicKey(key.publicKeyPem),
      Buffer.from(file.signature.value, 'base64'),
    );
    expect(ok).toBe(true);
  });

  test('a changed count, a reformatted summary, an unknown key or junk all fail, saying which', async () => {
    const { ada, ws, project } = await setUp();
    await fileIssue(ada, ws, project.id, 'One');
    const page = await published(ada, ws);
    const { file } = (await readPage(page.slug)).json();

    const tampered = { ...file, summary: file.summary.replace('"count":1,', '"count":9,') };
    expect(tampered.summary).not.toBe(file.summary);
    expect(await answerOf(tampered)).toEqual({ ok: false, reason: 'bad_signature' });

    const pretty = { ...file, summary: JSON.stringify(JSON.parse(file.summary), null, 2) };
    expect(await answerOf(pretty)).toEqual({ ok: false, reason: 'not_canonical' });

    const unknown = { ...file, signature: { ...file.signature, keyId: '0123456789abcdef' } };
    expect(await answerOf(unknown)).toEqual({ ok: false, reason: 'unknown_key' });

    expect(await answerOf({ hello: 'world' })).toEqual({ ok: false, reason: 'not_file' });
    const notSummary = { ...file, summary: '{"a":1}' };
    expect(await answerOf(notSummary)).toEqual({ ok: false, reason: 'not_summary' });
  });

  test('a page signed before the key changed still checks with the retired key', async () => {
    const { ada, ws } = await setUp();
    const page = await published(ada, ws);
    const { file } = (await readPage(page.slug)).json();
    const retired = proofKeysFrom(TEST_PROOF_RETIRED_SEED, '').signer!;
    const old = {
      ...file,
      signature: {
        ...file.signature,
        keyId: retired.keyId,
        value: signProofText(retired.key, file.summary),
      },
    };
    expect(await answerOf(old)).toMatchObject({ ok: true, keyId: retired.keyId });
  });

  test('checks are rate limited per network', async () => {
    let last = 0;
    for (let i = 0; i < 31; i += 1) last = (await check({})).statusCode;
    expect(last).toBe(429);
  });
});

describe('when the person or the workspace goes', () => {
  test('leaving the workspace takes the page down', async () => {
    const { ada, ws } = await setUp();
    const page = await published(ada, ws);
    const left = await request(`${ws}/members/me`, { method: 'DELETE', actor: ada });
    expect(left.statusCode).toBe(204);
    expect((await readPage(page.slug)).statusCode).toBe(410);
  });

  test('being removed takes it down too', async () => {
    const { ada, owner, ws } = await setUp();
    const page = await published(ada, ws);
    const removed = await request(`${ws}/members/${ada.id}`, { method: 'DELETE', actor: owner });
    expect(removed.statusCode).toBe(204);
    expect((await readPage(page.slug)).statusCode).toBe(410);
  });

  test('deleting the account deletes every page, tombstones too', async () => {
    const { ada, ws } = await setUp();
    const first = await published(ada, ws);
    const second = await published(ada, ws);
    const deleted = await request('/auth/me', {
      method: 'DELETE',
      actor: ada,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(deleted.statusCode).toBe(204);
    const { db } = await getHarness();
    expect(
      await db.select().from(publishedProofs).where(eq(publishedProofs.userId, ada.id)),
    ).toEqual([]);
    expect((await readPage(first.slug)).statusCode).toBe(404);
    expect((await readPage(second.slug)).statusCode).toBe(404);
  });

  test('removing the workspace deletes its pages', async () => {
    const { ada, owner, ws, workspace } = await setUp();
    const page = await published(ada, ws);
    const removed = await request(ws, {
      method: 'DELETE',
      actor: owner,
      payload: { password: ACTOR_PASSWORD },
    });
    expect(removed.statusCode).toBe(204);
    const { db } = await getHarness();
    expect(
      await db.select().from(publishedProofs).where(eq(publishedProofs.workspaceId, workspace.id)),
    ).toEqual([]);
    expect((await readPage(page.slug)).statusCode).toBe(404);
  });
});

describe('racing the account’s deletion', () => {
  test('a publish that starts while the membership is being deleted waits, then is refused', async () => {
    const { ada, ws, workspace } = await setUp();
    const { ownerDb } = await getHarness();
    let answer: Awaited<ReturnType<typeof publish>> | null = null;
    await ownerDb.transaction(async (tx) => {
      await tx
        .delete(workspaceMembers)
        .where(
          and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.userId, ada.id)),
        );
      // The publish passes its membership check (the delete is not committed)
      // and must then wait on the row, not read the old one and insert.
      const pending = publish(ada, ws).then((response) => {
        answer = response;
      });
      await Bun.sleep(1500);
      expect(answer).toBeNull();
      void pending;
    });
    while (answer === null) await Bun.sleep(50);
    expect((answer as { statusCode: number }).statusCode).toBe(404);
    const { db } = await getHarness();
    const live = await db
      .select()
      .from(publishedProofs)
      .where(and(eq(publishedProofs.userId, ada.id), isNull(publishedProofs.unpublishedAt)));
    expect(live).toEqual([]);
  });

  test('pages go after the memberships do, in the account’s deletion', async () => {
    const source = await Bun.file('backend/api/src/routes/account-deletion.ts').text();
    const membership = source.indexOf(
      'await tx.delete(workspaceMembers).where(eq(workspaceMembers.userId, userId));',
    );
    const pages = source.indexOf('await deleteProofsOf(tx, userId);');
    expect(membership).toBeGreaterThan(0);
    expect(pages).toBeGreaterThan(membership);
  });

  test('the proof lock comes before any membership row, as a publish takes them', async () => {
    // A publish holds the proof lock and then the membership row; a path
    // taking the row first and the lock second could deadlock against it.
    const deletion = await Bun.file('backend/api/src/routes/account-deletion.ts').text();
    const body = deletion.slice(deletion.indexOf('async function emptyAccount'));
    expect(body.indexOf('await holdProofs(')).toBeGreaterThan(0);
    expect(body.indexOf('await holdProofs(')).toBeLessThan(body.indexOf('queueCoverPurge('));
    expect(body.indexOf('await holdProofs(')).toBeLessThan(body.indexOf('await forgetInTrash('));

    const members = await Bun.file('backend/api/src/routes/members.ts').text();
    for (const who of ['userId', 'actor.id']) {
      const takeDown = members.indexOf(`await takeDownProofs(tx, ${who}, workspaceId);`);
      const media = members.indexOf(`await clearMembershipMedia(tx, workspaceId, ${who});`);
      expect({ who, first: takeDown > 0 && takeDown < media }).toEqual({ who, first: true });
    }
  });

  test('the public read says gone if the account is deleted or the membership is not there', async () => {
    const { ada, ws, workspace } = await setUp();
    const page = await published(ada, ws);
    const { ownerDb } = await getHarness();
    await ownerDb
      .delete(workspaceMembers)
      .where(
        and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.userId, ada.id)),
      );
    expect((await readPage(page.slug)).statusCode).toBe(410);

    const second = await setUp();
    const other = await published(second.ada, second.ws);
    await ownerDb.update(users).set({ deletedAt: new Date() }).where(eq(users.id, second.ada.id));
    expect((await readPage(other.slug)).statusCode).toBe(410);
  });

  test('made a guest, a person’s page goes down', async () => {
    const { ada, owner, ws } = await setUp();
    const page = await published(ada, ws);
    const changed = await request(`${ws}/members/${ada.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { role: 'GUEST' },
    });
    expect(changed.statusCode).toBe(200);
    expect((await readPage(page.slug)).statusCode).toBe(410);
  });
});

describe('what a summary can claim', () => {
  test('direction-changing characters are taken out of names before signing', async () => {
    const { ada, ws, workspace } = await setUp();
    const { ownerDb } = await getHarness();
    await ownerDb.update(users).set({ name: 'Ada\u202E evil\u2066' }).where(eq(users.id, ada.id));
    await ownerDb
      .update(workspaces)
      .set({ name: 'Team\u200F 4' })
      .where(eq(workspaces.id, workspace.id));
    const page = await published(ada, ws);
    const { summary } = (await readPage(page.slug)).json();
    expect(summary.person.name).toBe('Ada evil');
    expect(summary.workspace.name).toBe('Team 4');
  });

  test('the summary says how many people were in the workspace, never who', async () => {
    const { ada, ws } = await setUp();
    const page = await published(ada, ws);
    const { summary } = (await readPage(page.slug)).json();
    // Olive and Ada; Gus is a guest and agents are not people.
    expect(summary.workspace.members).toBe(2);
  });

  test('a summary that would not read back is refused before it is signed', async () => {
    const { ada, ws } = await setUp();
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(users)
      .set({ name: 'x'.repeat(300) })
      .where(eq(users.id, ada.id));
    const refused = await publish(ada, ws);
    expect(refused.statusCode).toBe(422);
    expect(refused.json().error).toBe('proof_not_valid');
  });
});

describe('the workspace’s say', () => {
  const setAllowed = (actor: Actor, ws: string, enabled: boolean) =>
    request(`${ws}/proof-pages-enabled`, { method: 'PUT', actor, payload: { enabled } });

  test('on by default; admins may turn it off, which takes every page down', async () => {
    const { ada, owner, ws, workspace } = await setUp();
    const page = await published(ada, ws);
    expect((await request(ws, { actor: ada })).json().workspace.proofPagesEnabled).toBe(true);

    expect((await setAllowed(ada, ws, false)).statusCode).toBe(403);
    const off = await setAllowed(owner, ws, false);
    expect(off.statusCode).toBe(200);
    expect(off.json() as unknown).toEqual({ proofPagesEnabled: false });
    expect((await readPage(page.slug)).statusCode).toBe(410);

    const refused = await publish(ada, ws);
    expect(refused.statusCode).toBe(403);
    expect(refused.json().error).toBe('proof_off_here');
    expect(await (await request(`${ws}/proof`, { actor: ada })).json()).toMatchObject({
      page: null,
      allowed: false,
    });

    const { db } = await getHarness();
    const [event] = await db
      .select({ payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspace.id),
          eq(auditEvents.eventType, 'workspace.proof_pages_enabled'),
        ),
      );
    expect(JSON.parse(event!.payload)).toEqual({ enabled: false, takenDown: 1 });

    expect((await setAllowed(owner, ws, true)).statusCode).toBe(200);
    expect((await publish(ada, ws)).statusCode).toBe(201);
  });
});

describe('reading pages', () => {
  test('reads are limited per network before anything is looked up', async () => {
    let last = 0;
    for (let i = 0; i < 121; i += 1) last = (await readPage('AAAAAAAAAAAAAAAAAAAAAA')).statusCode;
    expect(last).toBe(429);
  });
});

describe('your own copy', () => {
  test('the account copy lists your pages, up and taken down', async () => {
    const { ada, ws } = await setUp();
    const first = await published(ada, ws);
    const second = await published(ada, ws);
    const copy = await request('/me/export', {
      method: 'POST',
      actor: ada,
      payload: { password: ACTOR_PASSWORD },
    });
    expect(copy.statusCode).toBe(200);
    const pages = copy.json().proofPages as { path: string; live: boolean; workspace: string }[];
    expect(pages.map((p) => [p.path, p.live, p.workspace]).sort()).toEqual(
      [
        [first.path, false, 'Course team 4'],
        [second.path, true, 'Course team 4'],
      ].sort(),
    );
  });
});
