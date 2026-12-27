import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { signMail } from '@robis/api/email-in-signature';
import {
  attachments,
  auditEvents,
  boardEmailInboxes,
  comments,
  emailInMessages,
  issues,
} from '@robis/database';
import { and, eq } from 'drizzle-orm';
import {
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
 * Email in: an admin turns a board's address on, and the Worker's signed
 * posts become issues (in triage when it is on), replies become comments,
 * and machines' mail, repeats and unsigned posts are left out.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Made = {
  inbox: { enabled: boolean; address: string | null; localPart: string; hookPath: string };
  domain: string | null;
  secret: string | null;
};

async function board({ triage = false } = {}) {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Acme');
  const project = await createProject(owner, workspace.id, 'Support');
  const base = `/workspaces/${workspace.id}/projects/${project.id}`;
  if (triage) {
    const on = await request(base, {
      method: 'PATCH',
      actor: owner,
      payload: { triageEnabled: true },
    });
    expect(on.statusCode).toBe(200);
  }
  const enabled = await request(`${base}/email-in/enable`, {
    method: 'POST',
    actor: owner,
    payload: {},
  });
  expect(enabled.statusCode).toBe(200);
  const made = enabled.json() as Made;
  return { owner, workspace, project, base, made, secret: made.secret!, hook: hookOf(made) };
}

const hookOf = (made: Made) => made.inbox.hookPath.replace(/^\/api/, '');

let counter = 0;
const mail = (fields: Record<string, unknown> = {}) => {
  counter += 1;
  return {
    from: 'Sam Customer <sam@example.com>',
    to: 'support@example.com',
    subject: 'Printer on fire',
    text: 'It is smoking.\n\nOn Mon, Sam wrote:\n> old',
    messageId: `<m${counter}-${Date.now()}@mail.example.com>`,
    ...fields,
  };
};

function post(
  hook: string,
  secret: string,
  payload: unknown,
  { at = Math.floor(Date.now() / 1000), signature }: { at?: number; signature?: string } = {},
) {
  const body = JSON.stringify(payload);
  return request(hook, {
    method: 'POST',
    payload: body,
    headers: {
      'content-type': 'application/json',
      'x-robis-timestamp': String(at),
      'x-robis-signature': signature ?? signMail(secret, String(at), body),
    },
  });
}

async function boardIssues(projectId: string) {
  const { ownerDb } = await getHarness();
  return ownerDb.select().from(issues).where(eq(issues.projectId, projectId));
}

describe('setting it up', () => {
  test('turned on, it shows the secret once and the address once there is a domain', async () => {
    const { owner, workspace, base, made } = await board();
    expect(made.secret).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(made.inbox.enabled).toBe(true);
    expect(made.inbox.localPart).toMatch(/^support-[a-z0-9]{10}$/);
    expect(made.inbox.address).toBeNull();

    const domain = await request(`/workspaces/${workspace.id}/email-in-domain`, {
      method: 'PUT',
      actor: owner,
      payload: { domain: ' Example.COM ' },
    });
    expect(domain.json() as unknown).toEqual({ domain: 'example.com' });
    const read = await request(`${base}/email-in`, { actor: owner });
    expect(read.json().inbox.address).toBe(`${made.inbox.localPart}@example.com`);
    expect(JSON.stringify(read.json())).not.toContain(made.secret!);

    // On again after off: the same address and secret, not shown again.
    await request(`${base}/email-in/disable`, { method: 'POST', actor: owner, payload: {} });
    const again = await request(`${base}/email-in/enable`, {
      method: 'POST',
      actor: owner,
      payload: {},
    });
    expect(again.json().secret).toBeNull();
    expect(again.json().inbox.localPart).toBe(made.inbox.localPart);
  });

  test('a domain that is not one is refused', async () => {
    const { owner, workspace } = await board();
    const bad = await request(`/workspaces/${workspace.id}/email-in-domain`, {
      method: 'PUT',
      actor: owner,
      payload: { domain: 'not a domain' },
    });
    expect(bad.statusCode).toBe(400);
  });

  test('a member who is not an admin cannot see or change it', async () => {
    const { owner, workspace, base } = await board();
    const member = await createActor('Member');
    await addMember(owner, workspace.id, member, 'MEMBER');
    const read = await request(`${base}/email-in`, { actor: member });
    expect([403, 404]).toContain(read.statusCode);
    const change = await request(`${base}/email-in/rotate`, {
      method: 'POST',
      actor: member,
      payload: {},
    });
    expect([403, 404]).toContain(change.statusCode);
  });

  test('changes are in the audit trail, never the secret', async () => {
    const { workspace, secret } = await board();
    const { ownerDb } = await getHarness();
    const rows = await ownerDb
      .select()
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspace.id),
          eq(auditEvents.eventType, 'email_in.enabled'),
        ),
      );
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(secret);
  });
});

describe('a new mail', () => {
  test('becomes an issue on the board, the sender written in, the quote cut', async () => {
    const { project, hook, secret } = await board();
    const sent = await post(hook, secret, mail());
    expect(sent.statusCode).toBe(201);
    expect(sent.json().outcome).toBe('issue');
    const [issue] = await boardIssues(project.id);
    expect(issue!.title).toBe('Printer on fire');
    expect(issue!.description).toBe('It is smoking.\n\nSent by email\nReply to: sam@example.com');
    expect(issue!.triageEnteredAt).toBeNull();
  });

  test('waits in triage when the board has triage on', async () => {
    const { project, hook, secret } = await board({ triage: true });
    expect((await post(hook, secret, mail())).statusCode).toBe(201);
    const [issue] = await boardIssues(project.id);
    expect(issue!.triageEnteredAt).not.toBeNull();
    expect(issue!.status).toBe('TODO');
  });

  test('HTML only is read as plain text, never kept as HTML', async () => {
    const { project, hook, secret } = await board();
    await post(
      hook,
      secret,
      mail({ text: null, html: '<p>Hi <script>x()</script><b>there</b></p>' }),
    );
    const [issue] = await boardIssues(project.id);
    expect(issue!.description!.startsWith('Hi there')).toBe(true);
    expect(issue!.description).not.toContain('<');
  });

  test('the same mail sent twice is filed once', async () => {
    const { project, hook, secret } = await board();
    const once = mail();
    expect((await post(hook, secret, once)).statusCode).toBe(201);
    const again = await post(hook, secret, once);
    expect(again.json().outcome).toBe('duplicate');
    expect(await boardIssues(project.id)).toHaveLength(1);
  });

  test('a file Robis keeps is attached; another is left off with a note', async () => {
    const { project, hook, secret } = await board();
    const sent = await post(
      hook,
      secret,
      mail({
        attachments: [
          {
            filename: 'log.txt',
            contentType: 'text/plain',
            base64: Buffer.from('a log').toString('base64'),
          },
          {
            filename: 'tool.exe',
            contentType: 'application/octet-stream',
            base64: Buffer.from('MZ\u0000\u0001').toString('base64'),
          },
        ],
      }),
    );
    expect(sent.json().leftOff).toBe(1);
    const [issue] = await boardIssues(project.id);
    expect(issue!.description).toContain('Not attached: tool.exe');
    const { ownerDb } = await getHarness();
    const files = await ownerDb
      .select()
      .from(attachments)
      .where(eq(attachments.issueId, issue!.id));
    expect(files).toHaveLength(1);
  });
});

describe('a reply', () => {
  test('naming a mail the board took becomes a comment on its issue', async () => {
    const { project, hook, secret } = await board();
    const first = mail();
    await post(hook, secret, first);
    const reply = await post(
      hook,
      secret,
      mail({ subject: 'Re: Printer on fire', text: 'Still smoking.', inReplyTo: first.messageId }),
    );
    expect(reply.json().outcome).toBe('comment');
    const [issue] = await boardIssues(project.id);
    expect(await boardIssues(project.id)).toHaveLength(1);
    const { ownerDb } = await getHarness();
    const said = await ownerDb.select().from(comments).where(eq(comments.issueId, issue!.id));
    expect(said.map((c) => c.body)).toEqual([
      'Still smoking.\n\nReplied by email from sam@example.com',
    ]);
  });

  test('a key in the subject reaches an issue that came by email, and no other', async () => {
    const { owner, project, base, hook, secret } = await board();
    await post(hook, secret, mail());
    const [mailed] = await boardIssues(project.id);
    const tagged = await post(
      hook,
      secret,
      mail({ subject: `Re: [${project.key}-${mailed!.number}] x` }),
    );
    expect(tagged.json().outcome).toBe('comment');

    // An issue the team filed themselves is not reachable by mail.
    const own = await request(`${base}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Internal' },
    });
    expect(own.statusCode).toBe(201);
    const number = own.json().issue.number as number;
    const outsider = await post(
      hook,
      secret,
      mail({ subject: `[${project.key}-${number}] hello` }),
    );
    expect(outsider.json().outcome).toBe('issue');
  });
});

describe('left out', () => {
  test('auto-replies and bounces are answered and not kept', async () => {
    const { project, hook, secret } = await board();
    const auto = await post(hook, secret, mail({ autoSubmitted: 'auto-replied' }));
    expect(auto.json() as unknown).toEqual({ outcome: 'dropped', reason: 'automated' });
    const bounce = await post(hook, secret, mail({ from: 'MAILER-DAEMON@mx.example.com' }));
    expect(bounce.json().reason).toBe('automated');
    expect(await boardIssues(project.id)).toHaveLength(0);
  });

  test('a wrong, stale or missing signature, or an address turned off, is not found', async () => {
    const { owner, base, project, hook, secret } = await board();
    expect((await post(hook, 'wrong-secret', mail())).statusCode).toBe(404);
    const stale = Math.floor(Date.now() / 1000) - 10 * 60;
    expect((await post(hook, secret, mail(), { at: stale })).statusCode).toBe(404);
    expect((await post(hook, secret, mail(), { signature: 'sha256=00' })).statusCode).toBe(404);
    expect((await post('/hooks/email/nope', secret, mail())).statusCode).toBe(404);
    await request(`${base}/email-in/disable`, { method: 'POST', actor: owner, payload: {} });
    expect((await post(hook, secret, mail())).statusCode).toBe(404);
    expect(await boardIssues(project.id)).toHaveLength(0);
  });

  test('a new address stops the old hook and secret at once', async () => {
    const { owner, base, hook, secret } = await board();
    const rotated = await request(`${base}/email-in/rotate`, {
      method: 'POST',
      actor: owner,
      payload: {},
    });
    const made = rotated.json() as Made;
    expect(made.secret).not.toBe(secret);
    expect((await post(hook, secret, mail())).statusCode).toBe(404);
    expect((await post(hookOf(made), made.secret!, mail())).statusCode).toBe(201);
  });

  test('a mail is known by a hash of its Message-ID, never the ID', async () => {
    const { hook, secret } = await board();
    const one = mail();
    await post(hook, secret, one);
    const { ownerDb } = await getHarness();
    const kept = await ownerDb.select().from(emailInMessages);
    expect(kept).toHaveLength(1);
    expect(kept[0]!.messageKey).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(kept)).not.toContain('mail.example.com');
    const inboxes = await ownerDb.select().from(boardEmailInboxes);
    expect(inboxes).toHaveLength(1);
  });
});
