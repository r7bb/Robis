import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { runApiJobs } from '@robis/api/automation-runner';
import { runExportJob } from '@robis/api/export-job';
import { boardSkillRatings, boardSkills, WORKSPACE_EXPORT_JOB } from '@robis/database';
import { localDiskStorage, readZip } from '@robis/storage';
import { eq } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  MEDIA_ROOT,
  request,
  resetDatabase,
  turnOnOrganizationMode,
} from './harness.ts';

/**
 * The skills matrix leaves with a workspace export (the list, and each
 * rating by person), each person's own ratings are in their account copy,
 * and deleting an account takes the person's ratings with it.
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

/** A board with two skills, Ana rating herself on both and Ben on one. */
async function rated() {
  const owner = await createActor('Owner');
  const ana = await createActor('Ana');
  const ben = await createActor('Ben');
  const workspace = await createWorkspace(owner, 'Harbour Trust');
  await turnOnOrganizationMode(owner, workspace.id);
  await addMember(owner, workspace.id, ana, 'MEMBER');
  await addMember(owner, workspace.id, ben, 'MEMBER');
  const ws = `/workspaces/${workspace.id}`;
  const batch = await request(`${ws}/skills/batch`, {
    method: 'POST',
    actor: owner,
    payload: {
      skills: [{ name: 'Finance and audit', description: 'Reading accounts' }, { name: 'Risk' }],
    },
  });
  expect(batch.json() as unknown).toEqual({ added: 2 });
  const skills = (await request(`${ws}/skills`, { actor: owner })).json().skills as {
    id: string;
    name: string;
  }[];
  const [finance, risk] = skills;
  if (!finance || !risk) throw new Error('the skills were not added');
  const rate = async (actor: Actor, skillId: string, level: number) => {
    const got = await request(`${ws}/skills/${skillId}/rating`, {
      method: 'PUT',
      actor,
      payload: { level },
    });
    expect(got.statusCode).toBe(200);
  };
  await rate(ana, finance.id, 2);
  await rate(ana, risk.id, 0);
  await rate(ben, risk.id, 1);
  return { owner, ana, ben, workspace, ws, finance, risk };
}

describe('a workspace export', () => {
  test('holds the list and each member’s ratings by person, not someone who left', async () => {
    const s = await rated();
    const zip = await downloaded(s.owner, s.workspace.id);
    expect(zip.lines('skills.jsonl')).toMatchObject([
      {
        type: 'skill',
        id: s.finance.id,
        name: 'Finance and audit',
        description: 'Reading accounts',
      },
      { type: 'skill', id: s.risk.id, name: 'Risk', description: null },
      {
        type: 'rating',
        userId: s.ana.id,
        name: 'Ana',
        skill: 'Finance and audit',
        level: 'strong',
      },
      { type: 'rating', userId: s.ana.id, name: 'Ana', skill: 'Risk', level: 'none' },
      { type: 'rating', userId: s.ben.id, name: 'Ben', skill: 'Risk', level: 'some' },
    ]);
    expect(zip.text.get('README.txt')).toContain('skills.jsonl');

    const removed = await request(`${s.ws}/members/${s.ben.id}`, {
      method: 'DELETE',
      actor: s.owner,
    });
    expect(removed.statusCode).toBe(204);
    const later = await downloaded(s.owner, s.workspace.id);
    const people = later
      .lines('skills.jsonl')
      .filter((line) => line.type === 'rating')
      .map((line) => line.name);
    expect(people).toEqual(['Ana', 'Ana']);
  });
});

describe('an account copy', () => {
  test('lists your own ratings, never anyone else’s', async () => {
    const s = await rated();
    const got = await request('/me/export', {
      method: 'POST',
      actor: s.ana,
      payload: { password: ACTOR_PASSWORD },
    });
    expect(got.statusCode).toBe(200);
    expect(got.json().skillRatings).toMatchObject([
      { workspace: 'Harbour Trust', skill: 'Finance and audit', level: 'strong' },
      { workspace: 'Harbour Trust', skill: 'Risk', level: 'none' },
    ]);
    expect(JSON.stringify(got.json().skillRatings)).not.toContain('some');
  });
});

describe('deleting an account', () => {
  test('removes the person’s ratings; the skills they added stay, no longer saying by whom', async () => {
    const s = await rated();
    const gone = await request('/auth/me', {
      method: 'DELETE',
      actor: s.ana,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(gone.statusCode).toBe(204);
    const { ownerDb } = await getHarness();
    const left = await ownerDb
      .select({ userId: boardSkillRatings.userId, level: boardSkillRatings.level })
      .from(boardSkillRatings)
      .where(eq(boardSkillRatings.workspaceId, s.workspace.id));
    expect(left).toEqual([{ userId: s.ben.id, level: 1 }]);

    const ada = await createActor('Ada');
    await addMember(s.owner, s.workspace.id, ada, 'ADMIN');
    const made = await request(`${s.ws}/skills`, {
      method: 'POST',
      actor: ada,
      payload: { name: 'Strategy' },
    });
    expect(made.statusCode).toBe(201);
    const adaGone = await request('/auth/me', {
      method: 'DELETE',
      actor: ada,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(adaGone.statusCode).toBe(204);
    const [strategy] = await ownerDb
      .select({ name: boardSkills.name, createdBy: boardSkills.createdBy })
      .from(boardSkills)
      .where(eq(boardSkills.id, made.json().skill.id));
    expect(strategy).toEqual({ name: 'Strategy', createdBy: null });
  });
});
