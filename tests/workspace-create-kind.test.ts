import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  auditEvents,
  documents,
  orgDates,
  quorumRules,
  seats,
  users,
  workspaces,
} from '@robis/database';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { closeHarness, createActor, getHarness, request, resetDatabase } from './harness.ts';

/**
 * What kind of workspace, chosen as it is made (O8): a team, as before, or
 * a member organization, with organization mode on and a template's
 * seats, dates and quorum added in the same transaction as the workspace,
 * audited as the switch in Settings, Features audits them.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const create = (actor: Awaited<ReturnType<typeof createActor>>, payload: object) =>
  request('/workspaces', { method: 'POST', actor, payload });

async function eventTypesOf(workspaceId: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ eventType: auditEvents.eventType })
    .from(auditEvents)
    .where(eq(auditEvents.workspaceId, workspaceId))
    .orderBy(asc(auditEvents.seq));
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(row.eventType, (counts.get(row.eventType) ?? 0) + 1);
  return Object.fromEntries(counts);
}

async function seatNamesOf(workspaceId: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ name: seats.name, binder: seats.binderDocumentId })
    .from(seats)
    .where(and(eq(seats.workspaceId, workspaceId), isNull(seats.archivedAt)))
    .orderBy(asc(seats.name));
  expect(rows.every((row) => row.binder !== null)).toBe(true);
  return rows.map((row) => row.name);
}

async function dateCountOf(workspaceId: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ id: orgDates.id })
    .from(orgDates)
    .where(eq(orgDates.workspaceId, workspaceId));
  return rows.length;
}

async function stored(workspaceId: string) {
  const { ownerDb } = await getHarness();
  const [row] = await ownerDb
    .select({
      organizationMode: workspaces.organizationMode,
      socialExtras: workspaces.socialExtras,
    })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  return row;
}

describe('a team, as before', () => {
  test('no choice makes a team: mode off, no seats, no dates, one created event', async () => {
    const owner = await createActor('Owner');
    const made = await create(owner, { name: 'Design team' });
    expect(made.statusCode).toBe(201);
    const { workspace } = made.json();
    expect(workspace.organizationMode).toBe(false);
    expect(workspace.role).toBe('OWNER');
    expect(await stored(workspace.id)).toEqual({ organizationMode: false, socialExtras: false });
    expect(await seatNamesOf(workspace.id)).toEqual([]);
    expect(await dateCountOf(workspace.id)).toBe(0);
    expect(await eventTypesOf(workspace.id)).toEqual({ 'workspace.created': 1 });
  });
});

describe('a member organization', () => {
  test('a Board of directors: mode on, its seats, dates and quorum, audited as the switch', async () => {
    const owner = await createActor('Owner');
    const made = await create(owner, {
      name: 'Harbour Trust board',
      organization: { template: 'student_government' },
    });
    expect(made.statusCode).toBe(201);
    const { workspace } = made.json();
    expect(workspace.organizationMode).toBe(true);
    expect(await stored(workspace.id)).toEqual({ organizationMode: true, socialExtras: false });
    expect(await seatNamesOf(workspace.id)).toEqual([
      'Director 1',
      'Director 2',
      'Director 3',
      'President',
      'Secretary',
      'Treasurer',
      'Vice president',
    ]);
    expect(await dateCountOf(workspace.id)).toBe(5);
    const { ownerDb } = await getHarness();
    const [quorum] = await ownerDb
      .select({ kind: quorumRules.kind })
      .from(quorumRules)
      .where(eq(quorumRules.workspaceId, workspace.id));
    expect(quorum).toEqual({ kind: 'majority' });
    // One event per step, as `PUT /organization` with the template records them.
    expect(await eventTypesOf(workspace.id)).toMatchObject({
      'workspace.created': 1,
      'workspace.organization_mode': 1,
      'seat.created': 7,
      'org_date.created': 5,
      'workspace.quorum_rule_set': 1,
      'workspace.organization_template': 1,
    });
    // The seats and dates answer at once, as for any organization.
    const listed = await request(`/workspaces/${workspace.id}/seats`, { actor: owner });
    expect(listed.statusCode).toBe(200);
  });

  test('no template: mode on and nothing else added', async () => {
    const owner = await createActor('Owner');
    const made = await create(owner, { name: 'Film society', organization: {} });
    expect(made.statusCode).toBe(201);
    const { workspace } = made.json();
    expect(workspace.organizationMode).toBe(true);
    expect(await seatNamesOf(workspace.id)).toEqual([]);
    expect(await eventTypesOf(workspace.id)).toEqual({
      'workspace.created': 1,
      'workspace.organization_mode': 1,
    });
  });

  test('a Club is named in its maker’s language', async () => {
    const owner = await createActor('Owner');
    const { ownerDb } = await getHarness();
    await ownerDb.update(users).set({ locale: 'es' }).where(eq(users.id, owner.id));
    const made = await create(owner, {
      name: 'Club de ajedrez',
      organization: { template: 'club' },
    });
    expect(made.statusCode).toBe(201);
    expect(await seatNamesOf(made.json().workspace.id)).toEqual([
      'Presidencia',
      'Responsable de eventos',
      'Secretaría',
      'Tesorería',
    ]);
  });

  test('an unknown template is 400, and nothing is made', async () => {
    const owner = await createActor('Owner');
    const refused = await create(owner, { name: 'Odd', organization: { template: 'senate' } });
    expect(refused.statusCode).toBe(400);
    const { ownerDb } = await getHarness();
    const rows = await ownerDb
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.createdBy, owner.id));
    expect(rows).toEqual([]);
  });

  test('a template that fails part way leaves no workspace, seat or binder behind', async () => {
    const owner = await createActor('Owner');
    const { ownerDb } = await getHarness();
    // The template's dates come after its seats and binders: fail there.
    await ownerDb.execute(sql`
      create or replace function test_refuse_org_date() returns trigger
      language plpgsql as $$ begin raise exception 'refused for the test'; end $$`);
    await ownerDb.execute(sql`
      create trigger test_refuse_org_date before insert on org_dates
      for each row execute function test_refuse_org_date()`);
    try {
      const failed = await create(owner, { name: 'Half made', organization: { template: 'club' } });
      expect(failed.statusCode).toBe(500);
    } finally {
      await ownerDb.execute(sql`drop trigger if exists test_refuse_org_date on org_dates`);
      await ownerDb.execute(sql`drop function if exists test_refuse_org_date()`);
    }
    const mine = await ownerDb
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.createdBy, owner.id));
    expect(mine).toEqual([]);
    expect(await ownerDb.select({ id: seats.id }).from(seats)).toEqual([]);
    const binders = await ownerDb
      .select({ id: documents.id })
      .from(documents)
      .where(eq(documents.createdBy, owner.id));
    expect(binders).toEqual([]);
  });
});
