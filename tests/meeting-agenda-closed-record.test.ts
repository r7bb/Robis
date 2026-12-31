import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { runApiJobs } from '@robis/api/automation-runner';
import { runExportJob } from '@robis/api/export-job';
import {
  documentText,
  loadDocument,
  meetings,
  minutesVersions,
  WORKSPACE_EXPORT_JOB,
} from '@robis/database';
import { localDiskStorage, readZip } from '@robis/storage';
import { eq } from 'drizzle-orm';
import {
  type Actor,
  closeHarness,
  getHarness,
  MEDIA_ROOT,
  request,
  resetDatabase,
} from './harness.ts';
import { board, type Trust } from './resolutions-setup.ts';

/**
 * A closed session item past the meeting: drafted minutes count it in a
 * part of their own and never name it, so the public record shows them
 * word for word, with a hash that matches and no closed item's words; a
 * workspace export, which only owners and admins take, keeps the item
 * whole.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const SECRET = { title: 'Quillfeather severance', notes: 'Advice from Marrowby counsel' };
const HOUR = 3_600_000;

async function ok<T>(response: Awaited<ReturnType<typeof request>>, status = 200): Promise<T> {
  if (response.statusCode !== status) {
    throw new Error(`Expected ${status}, got ${response.statusCode}: ${response.body}`);
  }
  return response.json() as T;
}

const call = (url: string, actor: Actor, method = 'POST', payload?: object) =>
  request(url, { method: method as 'POST', actor, ...(payload ? { payload } : {}) });

/** A meeting the owner organises, `hours` from now, with this agenda; its url. */
async function meetingWith(s: Trust, title: string, hours: number, items: object[]) {
  const made = await ok<{ meeting: { id: string } }>(
    await call(`${s.ws}/meetings`, s.owner, 'POST', {
      title,
      startsAt: new Date(Date.now() + hours * HOUR),
    }),
    201,
  );
  const url = `${s.ws}/meetings/${made.meeting.id}`;
  await ok(await call(`${url}/agenda`, s.owner, 'PUT', { items }));
  return { url, id: made.meeting.id };
}

const AGENDA = [
  { title: 'Welcome', purpose: 'information', minutes: 5 },
  { title: SECRET.title, purpose: 'decision', notes: SECRET.notes, closed: true },
  { title: 'Budget', purpose: 'decision' },
];

/** January's meeting, begun an hour ago, with a closed item; its minutes drafted. */
async function drafted(s: Trust) {
  const january = await meetingWith(s, 'Board, January', 1, AGENDA);
  const { ownerDb } = await getHarness();
  await ownerDb
    .update(meetings)
    .set({ startsAt: new Date(Date.now() - HOUR) })
    .where(eq(meetings.id, january.id));
  const made = await ok<{ minutes: { id: string; document: { id: string } } }>(
    await call(`${january.url}/minutes`, s.owner),
    201,
  );
  const { db } = await getHarness();
  const text = documentText(await loadDocument(db, made.minutes.document.id));
  return { january, minutesId: made.minutes.id, text };
}

describe('drafted minutes', () => {
  test('count a closed item in its own part, and never name it or quote its notes', async () => {
    const s = await board();
    const { text } = await drafted(s);
    expect(text).toContain(
      '## Agenda\n\n1. Welcome (For information, 5 minutes)\n2. Budget (For decision)\n\n## Closed session\n\n1 item was discussed in closed session.\n\n## Notes and reports',
    );
    expect(text).not.toContain('Quillfeather');
    expect(text).not.toContain('Marrowby');
  });
});

/** Approve the minutes at February's meeting by a motion the three voting seats carry. */
async function approve(s: Trust, minutesId: string) {
  await ok(await call(`${s.ws}/minutes/${minutesId}/submit`, s.owner));
  const february = await meetingWith(s, 'Board, February', 24 * 28, []);
  for (const person of [s.ana, s.ben, s.cy]) {
    await ok(
      await call(`${february.url}/attendance`, s.owner, 'PUT', {
        userId: person.id,
        present: true,
      }),
    );
  }
  const moved = await ok<{ motions: { id: string }[] }>(
    await call(`${february.url}/motions`, s.ana, 'POST', {
      minutes: { id: minutesId, action: 'approve' },
    }),
    201,
  );
  const motion = moved.motions.at(-1)!.id;
  await ok(await call(`${s.ws}/motions/${motion}/second`, s.ben, 'POST', {}));
  await ok(await call(`${s.ws}/motions/${motion}/debate`, s.owner));
  await ok(await call(`${s.ws}/motions/${motion}/vote`, s.owner, 'POST', { method: 'voice' }));
  await ok(
    await call(`${s.ws}/motions/${motion}/close`, s.owner, 'POST', {
      totals: { yes: 3, no: 0, abstain: 0 },
    }),
  );
}

describe('the public record', () => {
  test('shows the minutes as approved, with no closed item’s words, and their hash matches', async () => {
    const s = await board();
    const { minutesId } = await drafted(s);
    await approve(s, minutesId);
    const { path } = await ok<{ path: string }>(
      await call(`${s.ws}/public-record`, s.owner, 'PUT', { enabled: true }),
    );
    const token = path.split('/').at(-1)!;
    const page = await request(`/public/record/${token}`);
    expect(page.statusCode).toBe(200);
    expect(page.body).not.toContain('Quillfeather');
    expect(page.body).not.toContain('Marrowby');
    const [minutes] = page.json().minutes as { id: string; text: string; contentHash: string }[];
    expect(minutes!.text).toContain('## Closed session\n\n1 item was discussed in closed session.');

    // Word for word as approved, so the hash checks out on the page's own text.
    const { ownerDb } = await getHarness();
    const [kept] = await ownerDb
      .select({ text: minutesVersions.text })
      .from(minutesVersions)
      .where(eq(minutesVersions.minutesId, minutes!.id));
    expect(minutes!.text).toBe(kept!.text);
    expect(minutes!.contentHash).toBe(
      createHash('sha256').update(minutes!.text, 'utf8').digest('hex'),
    );
    const verified = await request(`/public/record/${token}/verify/minutes/${minutes!.id}`);
    expect(verified.statusCode).toBe(200);
    expect(verified.json().result).toBe('intact');
  });
});

const quiet = { error() {} };

async function exported(actor: Actor, workspaceId: string) {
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
  const file = entries.find((entry) => entry.name === 'meeting-agenda.jsonl');
  return new TextDecoder()
    .decode(file?.data)
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

describe('a workspace export', () => {
  test('keeps a closed item whole for the admins who take it; a member may not take one', async () => {
    const s = await board();
    await meetingWith(s, 'Board, January', 24, AGENDA);
    expect((await request(`${s.ws}/exports`, { method: 'POST', actor: s.eve })).statusCode).toBe(
      403,
    );
    const lines = await exported(s.adm, s.workspaceId);
    expect(lines.map((line) => [line.title, line.closed, line.notes])).toEqual([
      ['Welcome', false, null],
      [SECRET.title, true, SECRET.notes],
      ['Budget', false, null],
    ]);
  });
});
