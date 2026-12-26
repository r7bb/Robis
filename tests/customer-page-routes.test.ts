import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * The Customers page's reads: one customer's requests across every board,
 * open work first and then the newest asked, each with its issue, board and
 * note; read by anyone who sees requests on an issue, guests too; another
 * workspace's customer is not found. And the board's Customer filter: the
 * list narrows to one customer's issues, each card carries who asked, and
 * a saved view may not name another workspace's customer.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Requests = {
  customer: { id: string; name: string };
  requests: {
    issueId: string;
    key: string;
    title: string;
    status: string;
    projectId: string;
    projectName: string;
    note: string | null;
  }[];
  total: number;
};

async function board() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const file = async (title: string, projectId = project.id) =>
    (
      await request(`${ws}/projects/${projectId}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title },
      })
    ).json().issue as { id: string; number: number };
  return { owner, workspace, project, ws, file };
}

const ask = async (actor: Actor, ws: string, issueId: string, payload: object) => {
  const answer = await request(`${ws}/issues/${issueId}/customer-requests`, {
    method: 'POST',
    actor,
    payload,
  });
  expect(answer.statusCode).toBe(201);
  return answer.json<{ requests: { customerId: string; name: string }[] }>().requests;
};

const requestsOf = (actor: Actor, ws: string, customerId: string) =>
  request(`${ws}/customers/${customerId}/requests`, { actor });

describe('a customer’s requests', () => {
  test('across boards, open work first then the newest asked, with board and note', async () => {
    const { owner, workspace, project, ws, file } = await board();
    const mobile = await createProject(owner, workspace.id, 'Mobile');
    const first = await file('Export to CSV');
    const second = await file('Dark mode', mobile.id);
    const third = await file('Single sign-on');
    const [acme] = await ask(owner, ws, first.id, { name: 'Acme', note: 'Needs it monthly' });
    await ask(owner, ws, second.id, { name: 'acme' });
    await ask(owner, ws, third.id, { name: 'Acme', note: 'Before renewal' });
    // Someone else's request is not theirs.
    await ask(owner, ws, first.id, { name: 'Globex' });
    // Done work goes to the end, however new.
    await request(`${ws}/issues/${third.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { status: 'DONE' },
    });

    const answer = await requestsOf(owner, ws, acme!.customerId);
    expect(answer.statusCode).toBe(200);
    const body = answer.json<Requests>();
    expect(body.customer).toEqual({ id: acme!.customerId, name: 'Acme' });
    expect(body.total).toBe(3);
    expect(body.requests.map((r) => r.issueId)).toEqual([second.id, first.id, third.id]);
    expect(body.requests[0]).toMatchObject({
      title: 'Dark mode',
      status: 'TODO',
      projectId: mobile.id,
      projectName: 'Mobile',
      note: null,
    });
    expect(body.requests[1]).toMatchObject({
      key: `${project.key}-${first.number}`,
      projectName: 'Web App',
      note: 'Needs it monthly',
    });
    expect(body.requests[2]).toMatchObject({ status: 'DONE', note: 'Before renewal' });
  });

  test('a customer who asks for nothing now has an empty list', async () => {
    const { owner, ws, file } = await board();
    const issue = await file('Gone soon');
    const [hooli] = await ask(owner, ws, issue.id, { name: 'Hooli' });
    await request(`${ws}/issues/${issue.id}`, { method: 'DELETE', actor: owner });
    const body = (await requestsOf(owner, ws, hooli!.customerId)).json<Requests>();
    expect(body).toMatchObject({ customer: { name: 'Hooli' }, requests: [], total: 0 });
  });

  test('another workspace’s customer, or an id that is not one, is not found', async () => {
    const { owner, ws, file } = await board();
    const issue = await file('Mine');
    const [soylent] = await ask(owner, ws, issue.id, { name: 'Soylent' });
    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Theirs');
    const theirWs = `/workspaces/${theirs.id}`;
    expect((await requestsOf(stranger, theirWs, soylent!.customerId)).statusCode).toBe(404);
    expect((await requestsOf(owner, ws, 'not-an-id')).statusCode).toBe(404);
    // Nor may someone outside the workspace read it at its own address.
    expect((await requestsOf(stranger, ws, soylent!.customerId)).statusCode).toBe(404);
  });

  test('a guest reads them, as a guest sees requests on an issue', async () => {
    const { owner, workspace, ws, file } = await board();
    const issue = await file('Audit log export');
    const [wayne] = await ask(owner, ws, issue.id, { name: 'Wayne Enterprises', note: 'Q1' });
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    const answer = await requestsOf(guest, ws, wayne!.customerId);
    expect(answer.statusCode).toBe(200);
    expect(answer.json<Requests>().requests).toEqual([
      expect.objectContaining({ issueId: issue.id, note: 'Q1' }),
    ]);
  });
});

describe('the board’s customer filter', () => {
  test('the list narrows to one customer’s issues, and each card says who asked', async () => {
    const { owner, project, ws, file } = await board();
    const asked = await file('Asked for');
    const both = await file('Asked by both');
    const plain = await file('Nobody asked');
    const [acme] = await ask(owner, ws, asked.id, { name: 'Acme' });
    await ask(owner, ws, both.id, { name: 'Acme' });
    const [, globex] = await ask(owner, ws, both.id, { name: 'Globex' });

    const list = `${ws}/projects/${project.id}/issues`;
    type Listed = { issues: { id: string; customerIds: string[]; customerCount: number }[] };
    const all = (await request(list, { actor: owner })).json<Listed>().issues;
    const card = (id: string) => all.find((issue) => issue.id === id);
    expect(card(both.id)).toMatchObject({ customerCount: 2 });
    expect(new Set(card(both.id)?.customerIds)).toEqual(
      new Set([acme!.customerId, globex!.customerId]),
    );
    expect(card(plain.id)).toMatchObject({ customerIds: [], customerCount: 0 });

    const only = (
      await request(`${list}?customerId=${acme!.customerId}`, { actor: owner })
    ).json<Listed>().issues;
    expect(new Set(only.map((issue) => issue.id))).toEqual(new Set([asked.id, both.id]));
  });

  test('a saved view may not name another workspace’s customer', async () => {
    const { owner, project, ws } = await board();
    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Theirs');
    const theirProject = await createProject(stranger, theirs.id);
    const theirIssue = (
      await request(`/workspaces/${theirs.id}/projects/${theirProject.id}/issues`, {
        method: 'POST',
        actor: stranger,
        payload: { title: 'Theirs' },
      })
    ).json().issue as { id: string };
    const [initech] = await ask(stranger, `/workspaces/${theirs.id}`, theirIssue.id, {
      name: 'Initech',
    });
    const save = await request(`${ws}/projects/${project.id}/views`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Probe', filter: { customerId: initech!.customerId } },
    });
    expect(save.statusCode).toBe(400);
    expect(save.json<{ error: string }>().error).toBe('bad_filter');
  });
});
