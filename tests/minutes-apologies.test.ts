import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { documentText, loadDocument, meetingAttendees, meetings } from '@robis/database';
import { and, eq } from 'drizzle-orm';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
  turnOnOrganizationMode,
} from './harness.ts';
import { board } from './resolutions-setup.ts';

/**
 * Drafted minutes list apologies and absences after who was present.
 * Apologies: members who said no before the meeting began and did not
 * come. Absent: voting seat holders on the meeting's day who neither came
 * nor sent apologies; nobody when no voting seat is held. Someone who
 * has left the workspace is named in neither, and only names are written.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const HOUR = 3_600_000;
const ago = (hours: number) => new Date(Date.now() - hours * HOUR);

type Place = { ws: string; owner: Actor };

/** A meeting the owner organises, moved to have begun an hour ago. */
async function begun(s: Place, title: string) {
  const made = await request(`${s.ws}/meetings`, {
    method: 'POST',
    actor: s.owner,
    payload: { title, startsAt: new Date(Date.now() + 24 * HOUR) },
  });
  expect(made.statusCode).toBe(201);
  const id = made.json().meeting.id as string;
  const { ownerDb } = await getHarness();
  await ownerDb
    .update(meetings)
    .set({ startsAt: ago(1) })
    .where(eq(meetings.id, id));
  return id;
}

/** `person` says no to the meeting, the answer then dated `at` (null for no time). */
async function saidNo(s: Place, meetingId: string, person: Actor, at: Date | null) {
  const said = await request(`${s.ws}/meetings/${meetingId}/response`, {
    method: 'POST',
    actor: person,
    payload: { response: 'no' },
  });
  expect(said.statusCode).toBe(200);
  const { ownerDb } = await getHarness();
  await ownerDb
    .update(meetingAttendees)
    .set({ respondedAt: at })
    .where(and(eq(meetingAttendees.meetingId, meetingId), eq(meetingAttendees.userId, person.id)));
}

async function markPresent(s: Place, meetingId: string, people: Actor[]) {
  for (const person of people) {
    const marked = await request(`${s.ws}/meetings/${meetingId}/attendance`, {
      method: 'PUT',
      actor: s.owner,
      payload: { userId: person.id, present: true },
    });
    expect(marked.statusCode).toBe(200);
  }
}

/** Draft the meeting's minutes as its chair, and read the attendance part. */
async function attendance(s: Place, meetingId: string) {
  const made = await request(`${s.ws}/meetings/${meetingId}/minutes`, {
    method: 'POST',
    actor: s.owner,
  });
  expect(made.statusCode).toBe(201);
  const { db } = await getHarness();
  const text = documentText(await loadDocument(db, made.json().minutes.document.id));
  const start = text.indexOf('## Attendance\n\n') + '## Attendance\n\n'.length;
  return text.slice(start, text.indexOf('\n\n## Agenda'));
}

describe('apologies and absences in drafted minutes', () => {
  test('list those who said no before the start and did not come, after the present', async () => {
    const s = await board();
    const id = await begun(s, 'Spring meeting');
    await markPresent(s, id, [s.ana, s.ben, s.cy]);
    await saidNo(s, id, s.eve, ago(3));
    await saidNo(s, id, s.dee, ago(2));

    expect(await attendance(s, id)).toBe(
      'Present: Ana, Ben, Cy.\n\nApologies: Dee, Eve.\n\nQuorum: 3 of 3 voting seats present, 2 needed. Quorum was met.',
    );
  });

  test('a no given after the start, or with no time, is no apology', async () => {
    const s = await board();
    const id = await begun(s, 'Spring meeting');
    await markPresent(s, id, [s.ana, s.ben, s.cy]);
    await saidNo(s, id, s.dee, ago(0.5));
    await saidNo(s, id, s.eve, null);

    const part = await attendance(s, id);
    expect(part).toStartWith('Present: Ana, Ben, Cy.\n\nQuorum:');
    expect(part).not.toContain('Apologies');
  });

  test('someone who said no but came is present only', async () => {
    const s = await board();
    const id = await begun(s, 'Spring meeting');
    await saidNo(s, id, s.ana, ago(3));
    await markPresent(s, id, [s.ana, s.ben, s.cy]);

    const part = await attendance(s, id);
    expect(part).toStartWith('Present: Ana, Ben, Cy.\n\nQuorum:');
    expect(part).not.toContain('Apologies');
    expect(part).not.toContain('Absent');
  });

  test('absent names a voting seat holder who neither came nor sent apologies', async () => {
    const s = await board();
    const id = await begun(s, 'Spring meeting');
    await markPresent(s, id, [s.ana]);
    await saidNo(s, id, s.ben, ago(2));

    expect(await attendance(s, id)).toBe(
      'Present: Ana.\n\nApologies: Ben.\n\nAbsent: Cy.\n\nQuorum: 1 of 3 voting seats present, 2 needed. Quorum was not met.',
    );
  });

  test('with no voting seats nobody is absent, and nobody is guessed from the members', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner, 'Reading Circle');
    await turnOnOrganizationMode(owner, workspace.id);
    const s = { ws: `/workspaces/${workspace.id}`, owner };
    const ana = await createActor('Ana');
    const ben = await createActor('Ben');
    await addMember(owner, workspace.id, ana, 'MEMBER');
    await addMember(owner, workspace.id, ben, 'MEMBER');
    const id = await begun(s, 'Spring meeting');
    await saidNo(s, id, ana, ago(2));

    expect(await attendance(s, id)).toBe(
      'No one was marked present.\n\nApologies: Ana.\n\nQuorum: no voting seats are held.',
    );
  });

  test('someone who has left is named in neither', async () => {
    const s = await board();
    const id = await begun(s, 'Spring meeting');
    await markPresent(s, id, [s.ana, s.ben]);
    await saidNo(s, id, s.eve, ago(2));
    for (const gone of [s.eve, s.cy]) {
      const removed = await request(`${s.ws}/members/${gone.id}`, {
        method: 'DELETE',
        actor: s.owner,
      });
      expect(removed.statusCode).toBe(204);
    }

    const part = await attendance(s, id);
    expect(part).toStartWith('Present: Ana, Ben.\n\nQuorum: 2 of 2 voting seats present');
    expect(part).not.toContain('Eve');
    expect(part).not.toContain('Cy');
  });
});
