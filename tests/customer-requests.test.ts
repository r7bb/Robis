import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, customers } from '@robis/database';
import { CUSTOMERS_MAX, CUSTOMERS_PER_ISSUE_MAX } from '@robis/shared';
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
 * Customer requests: which customers asked for an issue. A name finds the
 * customer whatever its case or makes one, adding again changes the note,
 * the board's list counts them, a deleted issue or customer takes its
 * links with it, a guest may look but not add, and only admins rename or
 * delete a customer.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Requests = {
  requests: { customerId: string; name: string; note: string | null; createdAt: string }[];
};
type CustomerList = {
  customers: { id: string; name: string; openIssues: number; issues: number }[];
};

async function board() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const file = async (title: string) => {
    const made = await request(`${ws}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title },
    });
    return made.json().issue as { id: string };
  };
  return { owner, workspace, project, ws, file };
}

const ask = (actor: Actor, ws: string, issueId: string, payload: object) =>
  request(`${ws}/issues/${issueId}/customer-requests`, { method: 'POST', actor, payload });

const requestsOf = async (actor: Actor, ws: string, issueId: string) =>
  (await request(`${ws}/issues/${issueId}/customer-requests`, { actor })).json<Requests>().requests;

const customersOf = async (actor: Actor, ws: string) =>
  (await request(`${ws}/customers`, { actor })).json<CustomerList>().customers;

describe('customer requests', () => {
  test('a name finds the customer whatever its case, and adding again changes the note', async () => {
    const { owner, ws, file } = await board();
    const issue = await file('Export to CSV');
    const made = await ask(owner, ws, issue.id, { name: '  Acme Ltd ', note: 'Needs it monthly' });
    expect(made.statusCode).toBe(201);
    const [first] = made.json<Requests>().requests;
    expect(first).toMatchObject({ name: 'Acme Ltd', note: 'Needs it monthly' });

    const again = await ask(owner, ws, issue.id, { name: 'acme ltd', note: 'Now weekly' });
    expect(again.statusCode).toBe(201);
    const listed = again.json<Requests>().requests;
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ customerId: first!.customerId, note: 'Now weekly' });

    // No note leaves the one there.
    await ask(owner, ws, issue.id, { name: 'ACME LTD' });
    expect((await requestsOf(owner, ws, issue.id))[0]!.note).toBe('Now weekly');

    const other = await file('Dark mode');
    await ask(owner, ws, other.id, { name: 'Acme ltd' });
    const list = await customersOf(owner, ws);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: 'Acme Ltd', issues: 2, openIssues: 2 });
  });

  test('the board list counts them, and the note stays out of the trail', async () => {
    const { owner, workspace, project, ws, file } = await board();
    const issue = await file('Bulk edit');
    await ask(owner, ws, issue.id, { name: 'Globex', note: 'Private detail' });
    await ask(owner, ws, issue.id, { name: 'Initech' });
    const listed = await request(`${ws}/projects/${project.id}/issues`, { actor: owner });
    const card = listed
      .json<{ issues: { id: string; customerCount: number }[] }>()
      .issues.find((one) => one.id === issue.id);
    expect(card?.customerCount).toBe(2);

    const { ownerDb } = await getHarness();
    const trail = await ownerDb
      .select({ type: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(eq(auditEvents.workspaceId, workspace.id));
    const added = trail.filter((row) => row.type === 'issue.customer_request_added');
    expect(added).toHaveLength(2);
    expect(JSON.stringify(added)).not.toContain('Private detail');
  });

  test('remove takes the customer off the issue but keeps it in the workspace', async () => {
    const { owner, ws, file } = await board();
    const issue = await file('Single sign-on');
    const [made] = (await ask(owner, ws, issue.id, { name: 'Umbrella' })).json<Requests>().requests;
    const removed = await request(
      `${ws}/issues/${issue.id}/customer-requests/${made!.customerId}`,
      {
        method: 'DELETE',
        actor: owner,
      },
    );
    expect(removed.statusCode).toBe(200);
    expect(removed.json<Requests>().requests).toEqual([]);
    expect((await customersOf(owner, ws)).map((c) => c.name)).toEqual(['Umbrella']);
  });

  test('a deleted issue takes its requests with it', async () => {
    const { owner, ws, file } = await board();
    const issue = await file('Gone soon');
    await ask(owner, ws, issue.id, { name: 'Hooli' });
    await request(`${ws}/issues/${issue.id}`, { method: 'DELETE', actor: owner });
    expect(await customersOf(owner, ws)).toEqual([
      expect.objectContaining({ name: 'Hooli', issues: 0, openIssues: 0 }),
    ]);
  });

  test('another workspace’s issue or customer is not found', async () => {
    const { owner, ws, file } = await board();
    const mine = await file('Mine');
    const [theirsMade] = (await ask(owner, ws, mine.id, { name: 'Soylent' })).json<Requests>()
      .requests;
    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Theirs');
    const theirWs = `/workspaces/${theirs.id}`;
    expect((await ask(stranger, theirWs, mine.id, { name: 'Soylent' })).statusCode).toBe(404);
    expect(
      (await request(`${theirWs}/issues/${mine.id}/customer-requests`, { actor: stranger }))
        .statusCode,
    ).toBe(404);
    expect(
      (
        await request(`${theirWs}/customers/${theirsMade!.customerId}`, {
          method: 'DELETE',
          actor: stranger,
        })
      ).statusCode,
    ).toBe(404);
    expect(await customersOf(stranger, theirWs)).toEqual([]);
  });

  test('a guest may look but not add, and a member may not rename or delete', async () => {
    const { owner, workspace, ws, file } = await board();
    const issue = await file('Audit log export');
    const [made] = (await ask(owner, ws, issue.id, { name: 'Wayne Enterprises' })).json<Requests>()
      .requests;
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    expect((await ask(guest, ws, issue.id, { name: 'Stark' })).statusCode).toBe(403);
    expect(await requestsOf(guest, ws, issue.id)).toHaveLength(1);
    expect((await request(`${ws}/customers`, { actor: guest })).statusCode).toBe(200);

    const member = await createActor('Member');
    await addMember(owner, workspace.id, member, 'MEMBER');
    const path = `${ws}/customers/${made!.customerId}`;
    expect(
      (await request(path, { method: 'PATCH', actor: member, payload: { name: 'Wayne' } }))
        .statusCode,
    ).toBe(403);
    expect((await request(path, { method: 'DELETE', actor: member })).statusCode).toBe(403);
  });

  test('an admin renames, a taken name is refused, and deleting takes it off every issue', async () => {
    const { owner, ws, file } = await board();
    const issue = await file('Webhooks');
    const [made] = (await ask(owner, ws, issue.id, { name: 'Cyberdyne' })).json<Requests>()
      .requests;
    await ask(owner, ws, issue.id, { name: 'Tyrell' });
    const path = `${ws}/customers/${made!.customerId}`;
    const renamed = await request(path, {
      method: 'PATCH',
      actor: owner,
      payload: { name: 'Cyberdyne Systems' },
    });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json<{ customer: { name: string } }>().customer.name).toBe('Cyberdyne Systems');
    const taken = await request(path, {
      method: 'PATCH',
      actor: owner,
      payload: { name: 'tyrell' },
    });
    expect(taken.statusCode).toBe(409);

    expect((await request(path, { method: 'DELETE', actor: owner })).statusCode).toBe(204);
    expect((await requestsOf(owner, ws, issue.id)).map((r) => r.name)).toEqual(['Tyrell']);
  });

  test('at most the limit per issue and per workspace', async () => {
    const { owner, workspace, ws, file } = await board();
    const hub = await file('Everyone wants this');
    for (let n = 0; n < CUSTOMERS_PER_ISSUE_MAX; n++) {
      expect((await ask(owner, ws, hub.id, { name: `Customer ${n}` })).statusCode).toBe(201);
    }
    const extra = await ask(owner, ws, hub.id, { name: 'One too many' });
    expect(extra.statusCode).toBe(409);
    expect(extra.json<{ error: string }>().error).toBe('too_many');
    // The refused one was not kept either.
    expect(await customersOf(owner, ws)).toHaveLength(CUSTOMERS_PER_ISSUE_MAX);

    const { ownerDb } = await getHarness();
    const rest = CUSTOMERS_MAX - CUSTOMERS_PER_ISSUE_MAX;
    await ownerDb.insert(customers).values(
      Array.from({ length: rest }, (_, n) => ({
        workspaceId: workspace.id,
        name: `Filler ${n}`,
      })),
    );
    const other = await file('Something else');
    const full = await ask(owner, ws, other.id, { name: 'Brand new' });
    expect(full.statusCode).toBe(409);
    expect(full.json<{ error: string }>().error).toBe('too_many');
    // A customer already kept can still be added.
    expect((await ask(owner, ws, other.id, { name: 'customer 1' })).statusCode).toBe(201);
  });
});
