import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, issues, requestForms, workspaceMembers } from '@robis/database';
import { REQUEST_FORM_FOOTER } from '@robis/shared';
import { and, eq, isNotNull } from 'drizzle-orm';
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
 * A project's public request form: an admin turns it on, words it, takes a
 * new link or turns it off; anyone with the link reads only its words and
 * sends a request, which waits in triage. A script's request is answered
 * the same and not kept; every address that is not a form that is on is
 * the same not found; one form takes a capped number an hour.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type AdminForm = { enabled: boolean; title: string; intro: string; path: string };

/** Long enough ago that a person could have filled the form in. */
const longAgo = () => Date.now() - 60_000;

async function board({ triage = true } = {}) {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Acme');
  const project = await createProject(owner, workspace.id, 'Support');
  const base = `/workspaces/${workspace.id}/projects/${project.id}`;
  if (triage) {
    const on = await request(`/workspaces/${workspace.id}/projects/${project.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { triageEnabled: true },
    });
    expect(on.statusCode).toBe(200);
  }
  return { owner, workspace, project, base };
}

const change = (actor: Actor, base: string, what: 'enable' | 'disable' | 'rotate') =>
  request(`${base}/request-form/${what}`, { method: 'POST', actor, payload: {} });

const tokenOf = (form: AdminForm) => form.path.replace(/^\/r\//, '');

const readForm = (token: string) => request(`/public/request-forms/${token}`);

const send = (token: string, payload: Record<string, unknown>) =>
  request(`/public/request-forms/${token}`, { method: 'POST', payload });

async function fromForm() {
  const { ownerDb } = await getHarness();
  return ownerDb.select().from(issues).where(isNotNull(issues.requestFormId));
}

async function enabled(owner: Actor, base: string) {
  const on = await change(owner, base, 'enable');
  expect(on.statusCode).toBe(200);
  return on.json<{ form: AdminForm }>().form;
}

describe('setting up the form', () => {
  test('turning it on makes an unguessable link; off and on again keeps it; a new link replaces it', async () => {
    const { owner, base } = await board();
    const before = await request(`${base}/request-form`, { actor: owner });
    expect(before.json() as unknown).toEqual({ form: null });

    const form = await enabled(owner, base);
    expect(form).toMatchObject({ enabled: true, title: 'Send us a request', intro: '' });
    expect(tokenOf(form)).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect((await readForm(tokenOf(form))).statusCode).toBe(200);

    const off = await change(owner, base, 'disable');
    expect(off.json<{ form: AdminForm }>().form.enabled).toBe(false);
    expect((await readForm(tokenOf(form))).statusCode).toBe(404);

    const again = await enabled(owner, base);
    expect(again.path).toBe(form.path);

    const rotated = (await change(owner, base, 'rotate')).json<{ form: AdminForm }>().form;
    expect(rotated.path).not.toBe(form.path);
    expect((await readForm(tokenOf(form))).statusCode).toBe(404);
    expect((await readForm(tokenOf(rotated))).statusCode).toBe(200);

    const { ownerDb } = await getHarness();
    const events = await ownerDb
      .select({ type: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents);
    const types = events.map((event) => event.type);
    for (const type of ['request_form.enabled', 'request_form.disabled', 'request_form.rotated']) {
      expect(types).toContain(type);
    }
    // The address is the secret: it is never in the trail.
    expect(JSON.stringify(events)).not.toContain(tokenOf(rotated));
    expect(JSON.stringify(events)).not.toContain(tokenOf(form));
  });

  test('its words are plain text, without addresses, and the change is audited without them', async () => {
    const { owner, base } = await board();
    const form = await enabled(owner, base);
    const saved = await request(`${base}/request-form`, {
      method: 'PATCH',
      actor: owner,
      payload: { title: '  Ask the support team\n ', intro: 'We read every one.​' },
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json<{ form: AdminForm }>().form).toMatchObject({
      title: 'Ask the support team',
      intro: 'We read every one.',
    });
    const linked = await request(`${base}/request-form`, {
      method: 'PATCH',
      actor: owner,
      payload: { intro: 'Visit www.example.com instead' },
    });
    expect(linked.statusCode).toBe(400);

    const read = await readForm(tokenOf(form));
    expect(read.json() as unknown).toEqual({
      title: 'Ask the support team',
      intro: 'We read every one.',
      projectName: 'Support',
      workspaceName: 'Acme',
    });
    const { ownerDb } = await getHarness();
    const [updated] = await ownerDb
      .select({ payload: auditEvents.payload })
      .from(auditEvents)
      .where(eq(auditEvents.eventType, 'request_form.updated'));
    expect(JSON.stringify(updated?.payload)).not.toContain('every one');
  });

  test('only an admin sets it up; a member cannot see or turn it on', async () => {
    const { owner, workspace, base } = await board();
    const member = await createActor('Member');
    await addMember(owner, workspace.id, member, 'MEMBER');
    expect((await change(member, base, 'enable')).statusCode).toBe(403);
    expect((await request(`${base}/request-form`, { actor: member })).statusCode).toBe(403);
    const { ownerDb } = await getHarness();
    expect(await ownerDb.select().from(requestForms)).toHaveLength(0);

    const admin = await createActor('Admin');
    await addMember(owner, workspace.id, admin, 'ADMIN');
    expect((await change(admin, base, 'enable')).statusCode).toBe(200);
  });
});

describe('the public page', () => {
  test('shows the form’s words and the names, nothing else, never cached or indexed', async () => {
    const { owner, base } = await board();
    const form = await enabled(owner, base);
    const read = await readForm(tokenOf(form));
    expect(read.statusCode).toBe(200);
    expect(Object.keys(read.json()).sort()).toEqual([
      'intro',
      'projectName',
      'title',
      'workspaceName',
    ]);
    expect(read.headers['cache-control']).toBe('no-store');
    expect(read.headers['x-robots-tag']).toBe('noindex, nofollow');
  });

  test('an unknown, malformed or turned-off address is the same not found', async () => {
    const { owner, base } = await board();
    const form = await enabled(owner, base);
    await change(owner, base, 'disable');
    const answers = [
      await readForm(tokenOf(form)),
      await readForm('b'.repeat(43)),
      await readForm('nope'),
      await send(tokenOf(form), { title: 'Hello', startedAt: longAgo() }),
      await send('b'.repeat(43), { title: 'Hello', startedAt: longAgo() }),
    ];
    for (const answer of answers) {
      expect(answer.statusCode).toBe(404);
      expect(answer.body).toBe(answers[0]!.body);
    }
    expect(await fromForm()).toHaveLength(0);
  });

  test('with the board’s triage off, the form is closed', async () => {
    const { owner, base } = await board({ triage: false });
    const form = await enabled(owner, base);
    expect((await readForm(tokenOf(form))).statusCode).toBe(404);
  });
});

describe('sending a request', () => {
  test('files an issue waiting in triage, marked as from the form, with the reply address', async () => {
    const { owner, workspace, project, base } = await board();
    const form = await enabled(owner, base);
    const sent = await send(tokenOf(form), {
      title: 'Export my invoices',
      details: 'As a spreadsheet, please.',
      email: 'sam@example.com',
      website: '',
      startedAt: longAgo(),
    });
    expect(sent.statusCode).toBe(201);
    expect(sent.json() as unknown).toEqual({ ok: true });

    const [issue] = await fromForm();
    expect(issue).toMatchObject({
      projectId: project.id,
      title: 'Export my invoices',
      description: `As a spreadsheet, please.\n\n${REQUEST_FORM_FOOTER}\nReply to: sam@example.com`,
      createdBy: owner.id,
      assigneeId: null,
    });
    expect(issue?.triageEnteredAt).not.toBeNull();

    const inbox = await request(`/workspaces/${workspace.id}/projects/${project.id}/triage`, {
      actor: owner,
    });
    expect(inbox.json().items).toEqual([
      expect.objectContaining({ title: 'Export my invoices', fromRequestForm: true }),
    ]);
  });

  test('filed as the admin who last turned it on, or the owner once they may not file issues', async () => {
    const { owner, workspace, base } = await board();
    const admin = await createActor('Admin');
    await addMember(owner, workspace.id, admin, 'ADMIN');
    await enabled(owner, base);
    expect((await change(owner, base, 'disable')).statusCode).toBe(200);
    const form = await enabled(admin, base);

    await send(tokenOf(form), { title: 'First', website: '', startedAt: longAgo() });
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(workspaceMembers)
      .set({ role: 'GUEST' })
      .where(
        and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.userId, admin.id)),
      );
    await send(tokenOf(form), { title: 'Second', website: '', startedAt: longAgo() });

    const filed = await fromForm();
    expect(Object.fromEntries(filed.map((issue) => [issue.title, issue.createdBy]))).toEqual({
      First: admin.id,
      Second: owner.id,
    });
  });

  test('the hidden field filled, or sent too soon, is answered the same and nothing is kept', async () => {
    const { owner, base } = await board();
    const form = await enabled(owner, base);
    const filled = await send(tokenOf(form), {
      title: 'Cheap pills',
      website: 'http://spam.test',
      startedAt: longAgo(),
    });
    const quick = await send(tokenOf(form), { title: 'Cheap pills', startedAt: Date.now() });
    for (const answer of [filled, quick]) {
      expect(answer.statusCode).toBe(201);
      expect(answer.json() as unknown).toEqual({ ok: true });
    }
    expect(await fromForm()).toHaveLength(0);
  });

  test('one network sends a handful in ten minutes, then waits', async () => {
    const { owner, base } = await board();
    const form = await enabled(owner, base);
    for (let n = 0; n < 5; n++) {
      expect(
        (await send(tokenOf(form), { title: `Ask ${n}`, startedAt: longAgo() })).statusCode,
      ).toBe(201);
    }
    expect(
      (await send(tokenOf(form), { title: 'One more', startedAt: longAgo() })).statusCode,
    ).toBe(429);
    expect(await fromForm()).toHaveLength(5);
  });

  test('one form takes at most 50 requests an hour, however many networks send them', async () => {
    const { owner, workspace, project, base } = await board();
    await enabled(owner, base);
    const { ownerDb } = await getHarness();
    const [row] = await ownerDb.select().from(requestForms);
    await ownerDb.insert(issues).values(
      Array.from({ length: 50 }, (_, n) => ({
        workspaceId: workspace.id,
        projectId: project.id,
        number: 1000 + n,
        title: `Earlier ${n}`,
        position: `a${String(n).padStart(3, '0')}`,
        triageEnteredAt: new Date(),
        requestFormId: row!.id,
        createdBy: owner.id,
      })),
    );
    const capped = await send(row!.token, { title: 'One too many', startedAt: longAgo() });
    expect(capped.statusCode).toBe(429);
    expect(
      await ownerDb
        .select()
        .from(issues)
        .where(and(eq(issues.requestFormId, row!.id), eq(issues.title, 'One too many'))),
    ).toHaveLength(0);
  });

  test('refuses a blank title, a bad email or details past the limit', async () => {
    const { owner, base } = await board();
    const form = await enabled(owner, base);
    const token = tokenOf(form);
    expect((await send(token, { title: '  ', startedAt: longAgo() })).statusCode).toBe(400);
    expect(
      (await send(token, { title: 'Hi', email: 'nope', startedAt: longAgo() })).statusCode,
    ).toBe(400);
    expect(
      (await send(token, { title: 'Hi', details: 'x'.repeat(5001), startedAt: longAgo() }))
        .statusCode,
    ).toBe(400);
    expect(await fromForm()).toHaveLength(0);
  });
});
