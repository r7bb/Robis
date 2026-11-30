import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { loggableUrl } from '@robis/api/tracing';
import { auditEvents, publicPageToken, takeDownPublicPage, users } from '@robis/database';
import {
  can,
  cleanPublicText,
  PUBLIC_NOTES_MAX,
  PUBLIC_TITLE_MAX,
  publicDraftFrom,
  publicTextProblem,
  releaseNotes,
} from '@robis/shared';
import { and, asc, eq, like } from 'drizzle-orm';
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
 * Public release notes: an admin puts a shipped release's notes on a page
 * anyone with the address can read. What goes public is chosen and edited
 * first; keys, board names and people never go by default; taking it down
 * is at once; every address that is not a live page is the same not found.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const NOTES = releaseNotes({
  name: 'Version 2.0',
  shippedOn: '2026-11-30',
  issues: [
    { key: 'WEB-4', title: 'New pricing page', projectName: 'Web', status: 'DONE' },
    { key: 'APP-2', title: 'Offline sign-in', projectName: 'Codename Falcon', status: 'DONE' },
    { key: 'APP-3', title: 'Not done yet', projectName: 'Codename Falcon', status: 'TODO' },
  ],
});

describe('what may go public', () => {
  test('the draft is the done titles alone: no keys, no board names, no heading', () => {
    expect(publicDraftFrom(NOTES)).toBe('- Offline sign-in\n- New pricing page');
    expect(publicDraftFrom(null)).toBe('');
    expect(
      publicDraftFrom('Version 1, shipped 2026-01-01\n\nNothing was done in this release.'),
    ).toBe('');
  });

  test('hidden and direction-changing characters go; blank runs close up', () => {
    expect(cleanPublicText('  Fixed‮ login​\r\n\n\n\n- Faster\u0007  ')).toBe(
      'Fixed login\n\n- Faster',
    );
  });

  test('fillers that look like space are hidden too; tabs are spaces; emoji keep their joins', () => {
    expect(cleanPublicText('\u3164\u2800\u00AD')).toBe('');
    expect(cleanPublicText('a\tb')).toBe('a b');
    expect(cleanPublicText('\u{1F469}\u200D\u{1F4BB} shipped')).toBe(
      '\u{1F469}\u200D\u{1F4BB} shipped',
    );
  });

  test('web addresses, long lines and too much text are refused, saying why', () => {
    expect(publicTextProblem('- Faster sign-in', PUBLIC_NOTES_MAX)).toBeNull();
    expect(publicTextProblem('See https://evil.test/login', PUBLIC_NOTES_MAX)).toContain(
      'addresses',
    );
    expect(publicTextProblem('Go to www.example', PUBLIC_NOTES_MAX)).toContain('addresses');
    expect(publicTextProblem('Visit robis-login.com now', PUBLIC_NOTES_MAX)).toContain('addresses');
    // Look-alikes are folded first: a soft hyphen, a full-width dot, spaces around a dot.
    for (const sneaky of [
      'evil.c\u00ADom/login',
      'evil\u3002com',
      'evil . ru',
      'ｗｗｗ．evil',
      'help@evil.site',
    ]) {
      expect(publicTextProblem(sneaky, PUBLIC_NOTES_MAX)).toContain('addresses');
    }
    expect(
      publicTextProblem('Version 2.0 is faster. Sign in works offline.', PUBLIC_NOTES_MAX),
    ).toBeNull();
    expect(publicTextProblem('x'.repeat(PUBLIC_TITLE_MAX + 1), PUBLIC_TITLE_MAX)).toContain(
      `${PUBLIC_TITLE_MAX} characters`,
    );
    expect(publicTextProblem('x'.repeat(301), PUBLIC_NOTES_MAX)).toContain('each line');
    expect(publicTextProblem('-\n'.repeat(201), PUBLIC_NOTES_MAX)).toContain('lines');
  });

  test('only admins and owners may publish', () => {
    expect(can('OWNER', 'release:publish')).toBe(true);
    expect(can('ADMIN', 'release:publish')).toBe(true);
    expect(can('MEMBER', 'release:publish')).toBe(false);
    expect(can('GUEST', 'release:publish')).toBe(false);
  });

  test('a page’s address is kept out of the logs', () => {
    expect(loggableUrl(`/public/release-notes/${'a'.repeat(43)}`)).toBe(
      '/public/release-notes/[token]',
    );
  });
});

async function setUp() {
  const owner = await createActor('Owner');
  const member = await createActor('Member');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, member, 'MEMBER');
  const project = await createProject(owner, workspace.id, 'Web');
  const ws = `/workspaces/${workspace.id}`;
  const release = (
    await request(`${ws}/releases`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Version 2.0' },
    })
  ).json().release as { id: string };
  const issue = (
    await request(`${ws}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'New pricing page', status: 'DONE' },
    })
  ).json().issue as { id: string };
  await request(`${ws}/issues/${issue.id}`, {
    method: 'PATCH',
    actor: owner,
    payload: { releaseId: release.id },
  });
  const at = `${ws}/releases/${release.id}/publication`;
  const ship = () => request(`${ws}/releases/${release.id}/ship`, { method: 'POST', actor: owner });
  const publish = (actor: Actor, payload: unknown) =>
    request(at, { method: 'PUT', actor, payload });
  const page = (path: string) => request(`/public${path}`);
  return { owner, member, workspace, ws, release, at, ship, publish, page };
}

describe('publishing a release', () => {
  test('only once shipped, only by an admin with a confirmed address', async () => {
    const { owner, member, ship, publish } = await setUp();
    const early = await publish(owner, { title: 'Version 2.0', notes: '- Faster' });
    expect(early.json().error).toBe('release_not_shipped');
    await ship();
    const byMember = await publish(member, { title: 'Version 2.0', notes: '- Faster' });
    expect(byMember.statusCode).toBe(403);
    const { ownerDb } = await getHarness();
    await ownerDb.update(users).set({ emailVerifiedAt: null }).where(eq(users.id, owner.id));
    const unconfirmed = await publish(owner, { title: 'Version 2.0', notes: '- Faster' });
    expect(unconfirmed.statusCode).toBe(403);
  });

  test('the draft comes first; the page shows only its title, day and notes', async () => {
    const { owner, at, ship, publish, page } = await setUp();
    await ship();
    const before = (await request(at, { actor: owner })).json();
    expect(before).toEqual({
      publication: null,
      draft: { title: 'Version 2.0', notes: '- New pricing page' },
    });

    const made = await publish(owner, { title: ' Version 2.0 ', notes: before.draft.notes });
    expect(made.statusCode).toBe(200);
    const { path } = made.json().publication as { path: string };
    expect(path).toMatch(/^\/release-notes\/[A-Za-z0-9_-]{43}$/);

    const read = await page(path);
    expect(read.statusCode).toBe(200);
    expect(Object.keys(read.json()).sort()).toEqual(['notes', 'publishedAt', 'shippedOn', 'title']);
    expect(read.json()).toMatchObject({ title: 'Version 2.0', notes: '- New pricing page' });
    expect(read.headers['cache-control']).toBe('no-store');
    expect(read.headers['referrer-policy']).toBe('no-referrer');
    expect(read.headers['x-robots-tag']).toBe('noindex, nofollow');
  });

  test('a web address is refused with its reason', async () => {
    const { owner, ship, publish } = await setUp();
    await ship();
    const refused = await publish(owner, {
      title: 'Version 2.0',
      notes: 'Log in at http://x.test',
    });
    expect(refused.statusCode).toBe(400);
    expect(refused.json()).toMatchObject({ error: 'not_public' });
  });

  test('an edit keeps the address; taking it down ends it at once; again is a new one', async () => {
    const { owner, workspace, at, ship, publish, page } = await setUp();
    await ship();
    const first = (await publish(owner, { title: 'Version 2.0', notes: '- One' })).json()
      .publication.path as string;
    const edited = (await publish(owner, { title: 'Version 2.0', notes: '- One\n- Two' })).json()
      .publication.path as string;
    expect(edited).toBe(first);
    expect((await page(first)).json().notes).toBe('- One\n- Two');

    expect((await request(at, { method: 'DELETE', actor: owner })).statusCode).toBe(204);
    const gone = await page(first);
    const unknown = await page(`/release-notes/${'b'.repeat(43)}`);
    const malformed = await page('/release-notes/not-a-token');
    for (const answer of [gone, unknown, malformed]) expect(answer.statusCode).toBe(404);
    expect(gone.body).toBe(unknown.body);
    expect(gone.body).toBe(malformed.body);

    const again = (await publish(owner, { title: 'Version 2.0', notes: '- One' })).json()
      .publication.path as string;
    expect(again).not.toBe(first);

    const { ownerDb } = await getHarness();
    const trail = await ownerDb
      .select({ type: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspace.id),
          like(auditEvents.eventType, 'release.%publi%'),
        ),
      )
      .orderBy(asc(auditEvents.seq));
    expect(trail.map((event) => event.type)).toEqual([
      'release.published',
      'release.publication_updated',
      'release.unpublished',
      'release.published',
    ]);
    // The address is the secret: never in the trail.
    expect(trail.some((event) => String(event.payload).includes(first.slice(-43)))).toBe(false);
  });

  test('a title of fillers alone is no title; taking down a page that is not up is not found', async () => {
    const { owner, at, ship, publish } = await setUp();
    await ship();
    const blank = await publish(owner, { title: '\u3164\u2800', notes: '- One' });
    expect(blank.json()).toMatchObject({ error: 'not_public' });
    expect((await request(at, { method: 'DELETE', actor: owner })).statusCode).toBe(404);
  });

  test('removing the release takes its page with it', async () => {
    const { owner, ws, release, ship, publish, page } = await setUp();
    await ship();
    const path = (await publish(owner, { title: 'Version 2.0', notes: '- One' })).json().publication
      .path as string;
    await request(`${ws}/releases/${release.id}`, { method: 'DELETE', actor: owner });
    expect((await page(path)).statusCode).toBe(404);
  });

  test('another workspace’s release is not found', async () => {
    const { release, ship } = await setUp();
    await ship();
    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger);
    const answer = await request(`/workspaces/${theirs.id}/releases/${release.id}/publication`, {
      method: 'PUT',
      actor: stranger,
      payload: { title: 'Mine now', notes: '' },
    });
    expect(answer.statusCode).toBe(404);
  });
});

describe('taking a page down from the operator’s side', () => {
  test('by its address: gone at once, said on the workspace’s trail as Robis', async () => {
    const { owner, workspace, ship, publish, page } = await setUp();
    await ship();
    const path = (await publish(owner, { title: 'Version 2.0', notes: '- One' })).json().publication
      .path as string;
    const { ownerDb } = await getHarness();
    const gone = await takeDownPublicPage(ownerDb, `https://robis.example${path}?from=mail`);
    expect(gone).toEqual({ releaseName: 'Version 2.0', workspaceName: 'Engineering' });
    expect((await page(path)).statusCode).toBe(404);
    const [event] = await ownerDb
      .select({ type: auditEvents.eventType, actor: auditEvents.actorKind })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspace.id),
          eq(auditEvents.eventType, 'release.taken_down'),
        ),
      );
    expect(event).toEqual({ type: 'release.taken_down', actor: 'system' });
    expect(await takeDownPublicPage(ownerDb, path)).toBeNull();
  });

  test('the token is read from an address, a path or itself; anything else is none', () => {
    const token = 'a'.repeat(43);
    expect(publicPageToken(`https://x.test/release-notes/${token}`)).toBe(token);
    expect(publicPageToken(`/release-notes/${token}/`)).toBe(token);
    expect(publicPageToken(token)).toBe(token);
    expect(publicPageToken('not a page')).toBeNull();
  });
});

describe('the public changelog', () => {
  test('off until an admin turns it on; lists published notes newest first; off ends it', async () => {
    const { owner, member, ws, ship, publish } = await setUp();
    expect((await request(`${ws}/changelog`, { actor: owner })).json() as unknown).toEqual({
      path: null,
    });
    expect(
      (await request(`${ws}/changelog`, { method: 'PUT', actor: member, payload: {} })).statusCode,
    ).toBe(403);

    await ship();
    await publish(owner, { title: 'Version 2.0', notes: '- Faster' });
    const on = await request(`${ws}/changelog`, { method: 'PUT', actor: owner, payload: {} });
    const path = on.json().path as string;
    expect(path).toMatch(/^\/changelog\/[A-Za-z0-9_-]{43}$/);
    const again = await request(`${ws}/changelog`, { method: 'PUT', actor: owner, payload: {} });
    expect(again.json().path).toBe(path);

    const read = await request(`/public${path}`);
    expect(read.statusCode).toBe(200);
    expect(read.headers['x-robots-tag']).toBe('noindex, nofollow');
    expect(read.json().releases).toEqual([
      expect.objectContaining({ title: 'Version 2.0', notes: '- Faster' }),
    ]);

    expect((await request(`${ws}/changelog`, { method: 'DELETE', actor: owner })).statusCode).toBe(
      204,
    );
    expect((await request(`/public${path}`)).statusCode).toBe(404);
  });

  test('an operator can take it down by its address too', async () => {
    const { owner, ws } = await setUp();
    const path = (
      await request(`${ws}/changelog`, { method: 'PUT', actor: owner, payload: {} })
    ).json().path as string;
    const { ownerDb } = await getHarness();
    expect(await takeDownPublicPage(ownerDb, `https://robis.example${path}`)).toEqual({
      releaseName: 'the public changelog',
      workspaceName: 'Engineering',
    });
    expect((await request(`/public${path}`)).statusCode).toBe(404);
    expect(loggableUrl(`/public${path}`)).toBe('/public/changelog/[token]');
  });
});
