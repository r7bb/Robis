import { afterAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { runApiJobs } from '@robis/api/automation-runner';
import { runExportJob } from '@robis/api/export-job';
import { BOARD_ACCESS_EVENTS, issues, WORKSPACE_EXPORT_JOB } from '@robis/database';
import { localDiskStorage, readZip } from '@robis/storage';
import { eq } from 'drizzle-orm';
import { closeHarness, getHarness, MEDIA_ROOT, request, resetDatabase } from './harness.ts';
import {
  expectNothingOf,
  insiderCallers,
  outsiderCallers,
  privateBoardWorld,
  SECRET_BOARD,
  SECRET_COMMENT,
  SECRET_TITLE,
  type World,
} from './private-board-fixture.ts';

/**
 * Private boards in what gathers across boards: the feed, home and today,
 * calendars, insights and dashboards, profiles and records, initiatives,
 * releases, cycles, updates, the admin trail and the workspace export. Who
 * is not on a private board reads none of it there; who is, still does.
 */

// Each test builds a busy workspace with many people in it, one at a time.
setDefaultTimeout(60_000);
beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY_MS = 86_400_000;
const dayOf = (offset: number) => new Date(Date.now() + offset * DAY_MS).toISOString().slice(0, 10);

type Caller = ReturnType<typeof insiderCallers>[number]['options'];

async function ok(
  path: string,
  options: Caller & { method?: string; payload?: unknown },
  status = 200,
) {
  const response = await request(path, options as Parameters<typeof request>[1]);
  if (response.statusCode !== status) {
    throw new Error(`${path}: ${response.statusCode} ${response.body}`);
  }
  return response.json();
}

/**
 * The private board with a week of work on it: an open issue due today in
 * a running cycle and a release, one finished, one handed to a member not
 * on the board (as if they were taken off it), an initiative over it, a
 * milestone, an update, and a shared dashboard tile on it.
 */
async function busyWorld() {
  const world = await privateBoardWorld();
  const { workspace, board, issue, owner } = world;
  const ws = `/workspaces/${workspace.id}`;
  const as = { actor: owner };
  const cycle = (
    await ok(
      `${ws}/projects/${board.id}/cycles`,
      {
        ...as,
        method: 'POST',
        payload: { name: 'Sprint nine', startsOn: dayOf(-1), endsOn: dayOf(6) },
      },
      201,
    )
  ).cycle as { id: string };
  const release = (
    await ok(`${ws}/releases`, { ...as, method: 'POST', payload: { name: 'Spring drop' } }, 201)
  ).release as { id: string };
  await ok(`${ws}/issues/${issue.id}`, {
    ...as,
    method: 'PATCH',
    payload: {
      dueOn: dayOf(0),
      assigneeId: owner.id,
      status: 'IN_PROGRESS',
      cycleId: cycle.id,
      releaseId: release.id,
    },
  });
  const done = (
    await ok(
      `${ws}/projects/${board.id}/issues`,
      { ...as, method: 'POST', payload: { title: `${SECRET_TITLE} shipped` } },
      201,
    )
  ).issue as { id: string };
  await ok(`${ws}/issues/${done.id}`, { ...as, method: 'PATCH', payload: { status: 'DONE' } });
  const handed = (
    await ok(
      `${ws}/projects/${board.id}/issues`,
      { ...as, method: 'POST', payload: { title: `${SECRET_TITLE} handed` } },
      201,
    )
  ).issue as { id: string };
  const { ownerDb } = await getHarness();
  await ownerDb
    .update(issues)
    .set({ assigneeId: world.outsiders.member.id, dueOn: dayOf(0) })
    .where(eq(issues.id, handed.id));
  const initiative = (
    await ok(`${ws}/initiatives`, { ...as, method: 'POST', payload: { name: 'Grow' } }, 201)
  ).initiative as { id: string };
  await ok(
    `${ws}/initiatives/${initiative.id}/projects`,
    { ...as, method: 'POST', payload: { projectId: board.id } },
    201,
  );
  const milestone = (
    await ok(
      `${ws}/projects/${board.id}/milestones`,
      { ...as, method: 'POST', payload: { name: 'Halfway' } },
      201,
    )
  ).milestone as { id: string };
  const update = (
    await ok(
      `${ws}/projects/${board.id}/updates`,
      { ...as, method: 'POST', payload: { health: 'on_track', body: 'Going fine' } },
      201,
    )
  ).update as { id: string };
  await ok(
    `${ws}/dashboards`,
    {
      ...as,
      method: 'POST',
      payload: {
        name: 'Team',
        shared: true,
        widgets: [
          { kind: 'flow', options: { projectId: board.id } },
          { kind: 'flow', options: {} },
        ],
      },
    },
    201,
  );
  return { world, ws, cycle, release, initiative, milestone, update, done, handed };
}

type Busy = Awaited<ReturnType<typeof busyWorld>>;

/** Every read that gathers across boards, as a path. */
function gatheringPaths({ world, ws, release, initiative }: Busy) {
  const from = new Date(Date.now() - 3 * DAY_MS).toISOString();
  const to = new Date(Date.now() + 3 * DAY_MS).toISOString();
  const owner = world.owner.id;
  return [
    `${ws}/feed/projects`,
    `${ws}/feed/celebrations`,
    `${ws}/feed/week`,
    `${ws}/activity`,
    `${ws}/calendar?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    `${ws}/today`,
    `${ws}/standup`,
    `${ws}/insights/flow`,
    `${ws}/insights/breakdown?measure=open&slice=board&period=4w`,
    `${ws}/insights/breakdown?measure=done&slice=board&period=4w`,
    `${ws}/insights/workload`,
    `${ws}/dashboards`,
    `${ws}/my-year`,
    `${ws}/people/${owner}`,
    `${ws}/people/${owner}/activity-days`,
    `${ws}/contribution?user=${owner}`,
    `${ws}/contribution`,
    `${ws}/observer/people/${owner}`,
    `${ws}/initiatives`,
    `${ws}/initiatives/${initiative.id}`,
    `${ws}/releases`,
    `${ws}/releases/${release.id}`,
    `${ws}/releases/${release.id}/forecast`,
    `${ws}/cycles/current`,
    `${ws}/week`,
    `${ws}/project-updates/latest`,
    '/workspaces/overview',
    `/workspaces/catch-up?since=${encodeURIComponent(from)}`,
  ];
}

/** Asserts no answer at these paths, whatever its status, names the private board. */
async function expectSilent(
  world: World,
  paths: readonly string[],
  callers = outsiderCallers(world),
) {
  for (const caller of callers) {
    for (const path of paths) {
      const response = await request(path, caller.options);
      expect([caller.label, path, response.statusCode < 500]).toEqual([caller.label, path, true]);
      expectNothingOf(world, response.body, `${caller.label} ${path}`);
    }
  }
}

describe('reads that gather across boards', () => {
  test('say nothing of a private board to anyone not on it', async () => {
    const busy = await busyWorld();
    const { world } = busy;
    await expectSilent(world, gatheringPaths(busy));
    // What the outsiders still see: the open board is there for them.
    const week = await request(`${busy.ws}/week`, { actor: world.outsiders.member });
    expect(week.statusCode).toBe(200);
  });

  test('show the private board to the people on it', async () => {
    const busy = await busyWorld();
    const { world, ws, release, initiative } = busy;
    const wanted: [string, string][] = [
      [`${ws}/releases/${release.id}`, SECRET_TITLE],
      [`${ws}/initiatives/${initiative.id}`, SECRET_BOARD],
      [`${ws}/cycles/current`, SECRET_BOARD],
      [`${ws}/week`, SECRET_TITLE],
      [`${ws}/project-updates/latest`, world.board.id],
      [`${ws}/dashboards`, world.board.id],
    ];
    for (const caller of insiderCallers(world)) {
      for (const [path, word] of wanted) {
        const response = await request(path, caller.options);
        expect([caller.label, path, response.statusCode]).toEqual([caller.label, path, 200]);
        expect([caller.label, path, response.body.includes(word)]).toEqual([
          caller.label,
          path,
          true,
        ]);
      }
    }
    const mine: [string, string][] = [
      [`${ws}/today`, SECRET_TITLE],
      ['/workspaces/overview', SECRET_TITLE],
      [`${ws}/insights/flow`, SECRET_BOARD],
      [`${ws}/activity`, SECRET_TITLE],
    ];
    for (const [path, word] of mine) {
      const response = await request(path, { actor: world.owner });
      expect([path, response.statusCode, response.body.includes(word)]).toEqual([path, 200, true]);
    }
  });

  test('one of a private board by its id is not found for anyone not on it', async () => {
    const busy = await busyWorld();
    const { world, ws, cycle, milestone, update } = busy;
    for (const caller of outsiderCallers(world)) {
      for (const path of [
        `${ws}/cycles/${cycle.id}/burnup`,
        `${ws}/cycles/${cycle.id}/forecast`,
        `${ws}/projects/${world.board.id}/cycles`,
        `${ws}/projects/${world.board.id}/milestones`,
        `${ws}/projects/${world.board.id}/updates`,
        `${ws}/projects/${world.board.id}/hill`,
      ]) {
        const response = await request(path, caller.options);
        expect([caller.label, path, response.statusCode]).toEqual([caller.label, path, 404]);
        expectNothingOf(world, response.body, `${caller.label} ${path}`);
      }
    }
    const { admin } = world.outsiders;
    for (const [method, path, payload] of [
      ['PATCH', `${ws}/cycles/${cycle.id}`, { name: 'Renamed' }],
      ['PATCH', `${ws}/milestones/${milestone.id}`, { name: 'Renamed' }],
      ['DELETE', `${ws}/project-updates/${update.id}`, undefined],
      ['DELETE', `${ws}/initiatives/${busy.initiative.id}/projects/${world.board.id}`, undefined],
    ] as const) {
      const response = await request(path, { method, actor: admin, payload });
      expect([path, response.statusCode]).toEqual([path, 404]);
      expectNothingOf(world, response.body, `admin ${method} ${path}`);
    }
    // The people on the board still read them.
    const burnup = await request(`${ws}/cycles/${cycle.id}/burnup`, { actor: world.owner });
    expect(burnup.statusCode).toBe(200);
  });

  test('the calendar feed of someone not on the board leaves its issues out', async () => {
    const busy = await busyWorld();
    const { world, ws } = busy;
    const { member } = world.outsiders;
    await ok(`${ws}/issues/${world.openIssue.id}`, {
      actor: world.owner,
      method: 'PATCH',
      payload: { dueOn: dayOf(0), assigneeId: member.id },
    });
    const feedOf = async (actor: typeof member) => {
      const made = await ok('/me/calendar-feed', { actor, method: 'POST' }, 201);
      await ok('/me/calendar-feed', { actor, method: 'PATCH', payload: { dueIssues: true } });
      const path = new URL(made.url as string).pathname.replace(/^\/api/, '');
      const response = await request(path, {});
      expect(response.statusCode).toBe(200);
      return response.body;
    };
    const outside = await feedOf(member);
    expect(outside).toContain('Public pelican');
    expectNothingOf(world, outside, 'outsider calendar feed');
    expect(await feedOf(world.owner)).toContain(SECRET_TITLE);
  });
});

describe('the admin trail', () => {
  test('hides what happened on a private board, all but who may read it', async () => {
    const { world, ws } = await busyWorld();
    const read = await ok(`${ws}/audit/events`, { actor: world.outsiders.admin });
    const body = JSON.stringify(read);
    for (const secret of [
      SECRET_TITLE,
      SECRET_COMMENT,
      SECRET_BOARD,
      world.issue.id,
      world.comment.id,
    ]) {
      expect([secret, body.includes(secret)]).toEqual([secret, false]);
    }
    const events = read.events as { entity: { id: string }; type: string }[];
    const aboutBoard = events.filter((event) => event.entity.id === world.board.id);
    // Who was let onto the board stays on the record for every admin.
    expect(aboutBoard.map((event) => event.type)).toContain('project.person_added');
    for (const event of aboutBoard) {
      expect(BOARD_ACCESS_EVENTS as readonly string[]).toContain(event.type);
    }
    const owners = JSON.stringify(await ok(`${ws}/audit/events`, { actor: world.owner }));
    expect(owners).toContain(world.issue.id);
  });
});

describe('the workspace export', () => {
  test('by an admin not on a private board leaves the board out', async () => {
    const { world, ws } = await busyWorld();
    const { db } = await getHarness();
    const storage = localDiskStorage(MEDIA_ROOT);
    const quiet = { error() {} };
    const exported = async (actor: World['owner']) => {
      const asked = await ok(`${ws}/exports`, { actor, method: 'POST' }, 202);
      await runApiJobs(db, 'test-runner', quiet, {
        [WORKSPACE_EXPORT_JOB]: (payload) => runExportJob(db, storage, payload),
      });
      const link = await ok(`${ws}/exports/${asked.export.id}/link`, { actor, method: 'POST' });
      const got = await request((link.url as string).replace(/^\/api/, ''), { actor });
      expect(got.statusCode).toBe(200);
      const entries = readZip(new Uint8Array(got.rawPayload), 50_000_000);
      return entries.map((entry) => new TextDecoder().decode(entry.data)).join('\n');
    };
    const outside = await exported(world.outsiders.admin);
    expectNothingOf(world, outside, 'admin export');
    expect(outside).toContain('Public pelican');
    const inside = await exported(world.owner);
    expect(inside).toContain(SECRET_TITLE);
    expect(inside).toContain(SECRET_COMMENT);
  });
});
