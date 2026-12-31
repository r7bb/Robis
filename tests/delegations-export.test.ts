import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { runApiJobs } from '@robis/api/automation-runner';
import { runExportJob } from '@robis/api/export-job';
import { delegations, WORKSPACE_EXPORT_JOB } from '@robis/database';
import { localDiskStorage, readZip } from '@robis/storage';
import { eq } from 'drizzle-orm';
import { board, created, daysFrom, decision, oneOf, today } from './delegations-fixture.ts';
import {
  ACTOR_PASSWORD,
  type Actor,
  closeHarness,
  getHarness,
  MEDIA_ROOT,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * The register of delegated authority leaves with a workspace export,
 * ended delegations included; the delegations naming a person are in
 * their account copy; deleting an account leaves the register whole, the
 * person's delegations read as made to someone who has left; and a seat's
 * holder finds what is delegated to their seat in their welcome brief.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const quiet = { error() {} };

async function downloaded(actor: Actor, workspaceId: string) {
  const base = `/workspaces/${workspaceId}/exports`;
  const asked = await request(base, { method: 'POST', actor });
  expect(asked.statusCode).toBe(202);
  const { db } = await getHarness();
  await runApiJobs(db, 'test-runner', quiet, {
    [WORKSPACE_EXPORT_JOB]: (payload) => runExportJob(db, localDiskStorage(MEDIA_ROOT), payload),
  });
  const exportId = asked.json().export.id as string;
  const url = (await request(`${base}/${exportId}/link`, { method: 'POST', actor })).json()
    .url as string;
  const got = await request(url.replace(/^\/api/, ''), { actor });
  expect(got.statusCode).toBe(200);
  const entries = readZip(new Uint8Array(got.rawPayload), 10_000_000);
  const text = new Map(entries.map((e) => [e.name, new TextDecoder().decode(e.data)]));
  return {
    text,
    lines: (name: string) =>
      (text.get(name) ?? '')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Record<string, unknown>),
  };
}

/** A board with three delegations: to the Treasurer seat on a decision, to Ben, and one to Ana ended. */
async function delegated() {
  const s = await board();
  const scheme = await decision(s, s.owner, 'Scheme of delegation');
  const spending = await created(s, s.owner, {
    what: 'Approve spending',
    limit: 'up to £5,000 a payment',
    to: { kind: 'seat', seatId: s.treasurer?.id },
    decisionId: scheme.id,
  });
  const press = await created(s, s.owner, {
    what: 'Speak to the press',
    to: { kind: 'person', userId: s.ben.id },
    mayPassOn: true,
    sourceText: 'Board meeting 12 March',
  });
  const keys = await created(s, s.owner, {
    what: 'Hold the keys',
    to: { kind: 'person', userId: s.ana.id },
  });
  const ended = await request(`${s.ws}/delegations/${keys.id}/end`, {
    method: 'POST',
    actor: s.owner,
  });
  expect(ended.statusCode).toBe(200);
  return { ...s, scheme, spending, press, keys };
}

describe('a workspace export', () => {
  test('holds the whole register, ended delegations included, with seat names and decision keys', async () => {
    const s = await delegated();
    const zip = await downloaded(s.owner, s.workspace.id);
    expect(zip.lines('delegations.jsonl')).toMatchObject([
      {
        id: s.spending.id,
        what: 'Approve spending',
        limitText: 'up to £5,000 a payment',
        holderKind: 'seat',
        seatId: s.treasurer?.id,
        seatName: 'Treasurer',
        personId: null,
        decisionId: s.scheme.id,
        decisionKey: s.scheme.key,
        endedOn: null,
      },
      {
        id: s.press.id,
        holderKind: 'person',
        personId: s.ben.id,
        mayPassOn: true,
        sourceText: 'Board meeting 12 March',
        decisionKey: null,
      },
      { id: s.keys.id, personId: s.ana.id, endedOn: today() },
    ]);
    expect(zip.text.get('README.txt')).toContain('delegations.jsonl');
  });
});

describe('an account copy', () => {
  test('lists the delegations made to you by name, never those to your seat or to others', async () => {
    const s = await delegated();
    const got = await request('/me/export', {
      method: 'POST',
      actor: s.ana,
      payload: { password: ACTOR_PASSWORD },
    });
    expect(got.statusCode).toBe(200);
    expect(got.json().delegations).toEqual([
      {
        workspace: 'Harbour Trust',
        what: 'Hold the keys',
        limit: null,
        mayPassOn: false,
        startsOn: today(),
        endsOn: null,
        endedOn: today(),
      },
    ]);
    const bens = await request('/me/export', {
      method: 'POST',
      actor: s.ben,
      payload: { password: ACTOR_PASSWORD },
    });
    expect(bens.json().delegations.map((d: { what: string }) => d.what)).toEqual([
      'Speak to the press',
    ]);
  });
});

describe('deleting an account', () => {
  test('keeps the register whole: the person’s delegations read as made to someone who has left', async () => {
    const s = await delegated();
    const gone = await request('/auth/me', {
      method: 'DELETE',
      actor: s.ben,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(gone.statusCode).toBe(204);
    const { ownerDb } = await getHarness();
    const [row] = await ownerDb
      .select({ personId: delegations.personId, holderKind: delegations.holderKind })
      .from(delegations)
      .where(eq(delegations.id, s.press.id));
    expect(row).toEqual({ personId: null, holderKind: 'person' });
    expect((await oneOf(s, s.admin, s.press.id)).holder).toEqual({
      kind: 'person',
      seatId: null,
      seatName: null,
      userId: null,
      name: null,
      state: 'left',
    });

    const ownerGone = await request(`/workspaces/${s.workspace.id}/members/${s.admin.id}`, {
      method: 'PATCH',
      actor: s.owner,
      payload: { role: 'OWNER' },
    });
    expect(ownerGone.statusCode).toBe(200);
    const deleted = await request('/auth/me', {
      method: 'DELETE',
      actor: s.owner,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(deleted.statusCode).toBe(204);
    const kept = await ownerDb
      .select({ createdBy: delegations.createdBy, endedBy: delegations.endedBy })
      .from(delegations)
      .where(eq(delegations.workspaceId, s.workspace.id));
    expect(kept).toHaveLength(3);
    expect(kept.every((d) => d.createdBy === null && d.endedBy === null)).toBe(true);
  });
});

describe('the welcome brief', () => {
  test('lists to a seat’s holder what is delegated to the seat and in force today', async () => {
    const s = await delegated();
    await created(s, s.owner, {
      what: 'Sign cheques',
      to: { kind: 'seat', seatId: s.treasurer?.id },
      startsOn: daysFrom(today(), 5),
    });
    const brief = await request(`${s.ws}/welcome-brief`, { actor: s.ana });
    expect(brief.statusCode).toBe(200);
    const [seat] = brief.json().mySeats as {
      name: string;
      delegations: { id: string; what: string; limit: string | null }[];
    }[];
    expect(seat?.name).toBe('Treasurer');
    expect(seat?.delegations).toEqual([
      { id: s.spending.id, what: 'Approve spending', limit: 'up to £5,000 a payment' },
    ]);
  });
});
