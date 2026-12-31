import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { accountEvents, documentAuthorCounts, documents, workspaceMembers } from '@robis/database';
import { and, eq } from 'drizzle-orm';
import { act, ask, office } from './document-confirmations-fixture.ts';
import {
  ACTOR_PASSWORD,
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
  turnOnOrganizationMode,
} from './harness.ts';

/**
 * Download a copy of your account. Done when: it takes your password; it
 * holds your account, your workspaces and your profile in each, your
 * sessions, tokens, passkeys, settings, saved replies and your trail; it
 * holds no password, hash or secret and nothing of anyone else; and it is
 * recorded in your own trail.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const exportFor = (actor: Actor, password = ACTOR_PASSWORD) =>
  request('/me/export', { method: 'POST', actor, payload: { password } });

describe('a copy of your account', () => {
  test('is refused without the right password, and says nothing', async () => {
    const ana = await createActor('Ana');
    const wrong = await exportFor(ana, 'not the password at all');
    expect(wrong.statusCode).toBe(403);
    expect(wrong.json().error).toBe('password_incorrect');
    expect(wrong.body).not.toContain(ana.email);
  });

  test('holds your account, workspaces, tokens, settings and trail', async () => {
    const ana = await createActor('Ana');
    const workspace = await createWorkspace(ana, 'Studio');
    const board = await createProject(ana, workspace.id, 'Site');
    await request(`/workspaces/${workspace.id}/projects/${board.id}/watch`, {
      method: 'PUT',
      actor: ana,
    });
    // Starting a document follows it.
    await request(`/workspaces/${workspace.id}/documents`, {
      method: 'POST',
      actor: ana,
      payload: { title: 'Roadmap' },
    });
    await request(`/workspaces/${workspace.id}/favourites/project/${board.id}`, {
      method: 'PUT',
      actor: ana,
    });
    const made = await request('/me/tokens', {
      method: 'POST',
      actor: ana,
      payload: {
        name: 'Backup script',
        write: false,
        lifetimeDays: 30,
        workspaceIds: [workspace.id],
        password: ACTOR_PASSWORD,
      },
    });
    expect(made.statusCode).toBe(201);
    const secret = made.json().secret as string;
    await request('/me/saved-replies', {
      method: 'POST',
      actor: ana,
      payload: { title: 'Thanks', body: 'Thank you, looking now.' },
    });
    await request('/me/time-off', { method: 'PUT', actor: ana, payload: { days: ['2099-01-02'] } });
    // A reminder if no one answers, on a message of hers in a room.
    const room = await request(`/workspaces/${workspace.id}/channels`, {
      method: 'POST',
      actor: ana,
      payload: { name: 'design' },
    });
    const channelId = room.json().channel.id as string;
    const message = await request(`/workspaces/${workspace.id}/channels/${channelId}/messages`, {
      method: 'POST',
      actor: ana,
      payload: { body: 'Secret plans for the launch' },
    });
    const messageId = message.json().message.id as string;
    const reminded = await request(
      `/workspaces/${workspace.id}/messages/${messageId}/answer-reminder`,
      { method: 'POST', actor: ana, payload: { after: 'hour' } },
    );
    expect(reminded.statusCode).toBe(201);

    const copy = await exportFor(ana);
    expect(copy.statusCode).toBe(200);
    const body = copy.json();
    expect(body.format).toBe('robis-account');
    expect(body.account.email).toBe(ana.email);
    expect(body.account.name).toBe('Ana');
    expect(body.account.timeOff).toEqual(['2099-01-02']);
    expect(body.workspaces).toEqual([
      expect.objectContaining({ name: 'Studio', role: 'OWNER', profile: expect.any(Object) }),
    ]);
    expect(body.tokens).toEqual([
      expect.objectContaining({ name: 'Backup script', scopes: ['read'], workspaces: ['Studio'] }),
    ]);
    expect(body.sessions.length).toBeGreaterThan(0);
    expect(body.savedReplies).toEqual([
      expect.objectContaining({ title: 'Thanks', body: 'Thank you, looking now.' }),
    ]);
    expect(body.twoFactor).toEqual({ on: false, since: null });
    const events = body.trail.map((e: { event: string }) => e.event);
    expect(events).toContain('auth.token_created');
    // Oldest first, ending with this copy, and nothing left out.
    expect(events.at(-1)).toBe('auth.account_exported');
    expect(body.trailComplete).toBe(true);
    expect(body.boardWatches).toEqual([{ workspace: 'Studio', board: 'Site' }]);
    expect(body.documentFollows).toEqual([{ workspace: 'Studio', document: 'Roadmap' }]);
    expect(body.favourites).toEqual([
      expect.objectContaining({ workspace: 'Studio', kind: 'project', targetId: board.id }),
    ]);
    // Where and when, never which message nor its words.
    expect(body.answerReminders).toEqual([
      {
        workspace: 'Studio',
        place: 'room',
        dueAt: reminded.json().reminder.dueAt,
        createdAt: expect.any(String),
      },
    ]);
    expect(copy.body).not.toContain(messageId);
    expect(copy.body).not.toContain('Secret plans');

    // No secret of any kind, however it is spelt.
    expect(copy.body).not.toContain(secret);
    expect(copy.body).not.toContain('$argon2');
    expect(copy.body.toLowerCase()).not.toMatch(/hash|sealed|public_?key|credential/);
  });

  test('holds your polls and votes: where and when, never the question or which answer', async () => {
    const ana = await createActor('Ana');
    const bo = await createActor('Bo');
    const workspace = await createWorkspace(ana, 'Studio');
    await addMember(ana, workspace.id, bo, 'MEMBER');
    const base = `/workspaces/${workspace.id}`;
    const room = await request(`${base}/channels`, {
      method: 'POST',
      actor: ana,
      payload: { name: 'design' },
    });
    const channelId = room.json().channel.id as string;
    const start = async (actor: Actor, question: string, options: string[]) => {
      const made = await request(`${base}/channels/${channelId}/polls`, {
        method: 'POST',
        actor,
        payload: { question, options, multiple: true },
      });
      expect(made.statusCode).toBe(201);
      return made.json() as { message: { id: string }; poll: { options: { id: string }[] } };
    };
    const hers = await start(ana, 'Codename for the launch?', ['Kestrel', 'Larch', 'Moth']);
    const his = await start(bo, 'Secret offsite city?', ['Lisbon', 'Porto']);
    const voted = await request(`${base}/messages/${his.message.id}/poll/vote`, {
      method: 'PUT',
      actor: ana,
      payload: { optionIds: his.poll.options.map((option) => option.id) },
    });
    expect(voted.statusCode).toBe(200);

    const copy = await exportFor(ana);
    expect(copy.statusCode).toBe(200);
    const body = copy.json();
    expect(body.roomPolls).toEqual([
      {
        workspace: 'Studio',
        room: 'design',
        answers: 3,
        multiple: true,
        createdAt: expect.any(String),
        closesAt: null,
        closedAt: null,
      },
    ]);
    expect(body.roomPollVotes).toEqual([
      { workspace: 'Studio', room: 'design', picks: 2, votedAt: expect.any(String) },
    ]);
    for (const words of ['Codename', 'Kestrel', 'Secret offsite', 'Lisbon']) {
      expect(copy.body).not.toContain(words);
    }
    expect(copy.body).not.toContain(hers.message.id);
    // Bo's copy has his poll, and no vote of hers.
    const hisCopy = (await exportFor(bo)).json();
    expect(hisCopy.roomPolls).toHaveLength(1);
    expect(hisCopy.roomPollVotes).toEqual([]);
  });

  test('holds nothing of another account in the same workspace', async () => {
    const ana = await createActor('Ana');
    const bo = await createActor('Bo');
    const workspace = await createWorkspace(ana, 'Studio');
    await addMember(ana, workspace.id, bo, 'MEMBER');
    const copy = await exportFor(ana);
    expect(copy.statusCode).toBe(200);
    expect(copy.body).not.toContain(bo.email);
  });

  test('holds the reimbursement requests you filed and the seats you were given, no one else’s', async () => {
    const ana = await createActor('Ana');
    const bo = await createActor('Bo');
    const workspace = await createWorkspace(ana, 'Chess Club');
    await turnOnOrganizationMode(ana, workspace.id);
    await addMember(ana, workspace.id, bo, 'MEMBER');
    const ws = `/workspaces/${workspace.id}`;
    const seat = await request(`${ws}/seats`, {
      method: 'POST',
      actor: ana,
      payload: { name: 'Treasurer' },
    });
    const term = await request(`${ws}/seats/${seat.json().seat.id}/terms`, {
      method: 'POST',
      actor: ana,
      payload: { userId: bo.id, startsOn: '2026-09-01', endsOn: '2027-06-30' },
    });
    expect(term.statusCode).toBe(201);
    const filed = await request(`${ws}/reimbursements`, {
      method: 'POST',
      actor: bo,
      payload: {
        purpose: 'Board clocks',
        amountMinor: 4200,
        currency: 'EUR',
        spentOn: '2026-10-02',
      },
    });
    expect(filed.statusCode).toBe(201);

    const mine = (await exportFor(bo)).json();
    expect(mine.reimbursementRequests).toEqual([
      expect.objectContaining({
        workspace: 'Chess Club',
        purpose: 'Board clocks',
        amountMinor: 4200,
        currency: 'EUR',
        spentOn: '2026-10-02',
        state: 'draft',
        receipts: 0,
      }),
    ]);
    expect(mine.seatTerms).toEqual([
      { workspace: 'Chess Club', seat: 'Treasurer', startsOn: '2026-09-01', endsOn: '2027-06-30' },
    ]);
    const theirs = (await exportFor(ana)).json();
    expect(theirs.reimbursementRequests).toEqual([]);
    expect(theirs.seatTerms).toEqual([]);
  });

  test('holds your own dues marks, with the note left with them, and no one else’s', async () => {
    const ana = await createActor('Ana');
    const bo = await createActor('Bo');
    const workspace = await createWorkspace(ana, 'Chess Club');
    await turnOnOrganizationMode(ana, workspace.id);
    await addMember(ana, workspace.id, bo, 'MEMBER');
    const ws = `/workspaces/${workspace.id}`;
    const made = await request(`${ws}/dues`, {
      method: 'POST',
      actor: ana,
      payload: { name: 'Autumn dues', amountMinor: 1500, currency: 'GBP', dueOn: null },
    });
    expect(made.statusCode).toBe(201);
    const marked = await request(`${ws}/dues/${made.json().period.id}/marks/${bo.id}`, {
      method: 'PUT',
      actor: ana,
      payload: { status: 'paid', note: 'Cash at the stall' },
    });
    expect(marked.statusCode).toBe(200);

    const mine = (await exportFor(bo)).json();
    expect(mine.duesMarks).toEqual([
      expect.objectContaining({
        workspace: 'Chess Club',
        period: 'Autumn dues',
        amountMinor: 1500,
        currency: 'GBP',
        dueOn: null,
        status: 'paid',
        note: 'Cash at the stall',
      }),
    ]);
    expect(JSON.stringify(mine.duesMarks)).not.toContain(ana.id);
    expect((await exportFor(ana)).json().duesMarks).toEqual([]);
  });

  test('holds the service hours you logged, with any reason for a decline, and no one else’s', async () => {
    const ana = await createActor('Ana');
    const bo = await createActor('Bo');
    const workspace = await createWorkspace(ana, 'Key Club');
    await turnOnOrganizationMode(ana, workspace.id);
    await addMember(ana, workspace.id, bo, 'MEMBER');
    const ws = `/workspaces/${workspace.id}`;
    const logged = await request(`${ws}/service-hours`, {
      method: 'POST',
      actor: bo,
      payload: { servedOn: '2026-10-03', hours: 2.25, what: 'Food bank shift', note: 'Tins' },
    });
    expect(logged.statusCode).toBe(201);
    const declined = await request(`${ws}/service-hours/${logged.json().entry.id}/decline`, {
      method: 'POST',
      actor: ana,
      payload: { reason: 'Outside the club' },
    });
    expect(declined.statusCode).toBe(200);

    const mine = (await exportFor(bo)).json();
    expect(mine.serviceHours).toEqual([
      expect.objectContaining({
        workspace: 'Key Club',
        servedOn: '2026-10-03',
        hours: 2.25,
        what: 'Food bank shift',
        note: 'Tins',
        status: 'declined',
        declineReason: 'Outside the club',
      }),
    ]);
    expect(JSON.stringify(mine.serviceHours)).not.toContain(ana.id);
    expect((await exportFor(ana)).json().serviceHours).toEqual([]);
  });

  test('holds the shifts you signed up for, a place or the waitlist, and no one else’s', async () => {
    const ana = await createActor('Ana');
    const bo = await createActor('Bo');
    const workspace = await createWorkspace(ana, 'Key Club');
    await turnOnOrganizationMode(ana, workspace.id);
    await addMember(ana, workspace.id, bo, 'MEMBER');
    const ws = `/workspaces/${workspace.id}`;
    const made = await request(`${ws}/signup-sheets`, {
      method: 'POST',
      actor: ana,
      payload: {
        title: 'Food bank morning',
        heldOn: '2999-03-04',
        shifts: [{ label: 'Sorting tins', spots: 1, hours: 3 }],
      },
    });
    expect(made.statusCode).toBe(201);
    const sheet = made.json().sheet as { id: string; shifts: { id: string }[] };
    const signup = `${ws}/signup-sheets/${sheet.id}/shifts/${sheet.shifts[0]!.id}/signup`;
    expect((await request(signup, { method: 'POST', actor: ana })).statusCode).toBe(200);
    expect((await request(signup, { method: 'POST', actor: bo })).statusCode).toBe(200);

    const mine = (await exportFor(bo)).json();
    expect(mine.signups).toEqual([
      expect.objectContaining({
        workspace: 'Key Club',
        sheet: 'Food bank morning',
        heldOn: '2999-03-04',
        shift: 'Sorting tins',
        status: 'waiting',
        creditedAt: null,
      }),
    ]);
    expect(JSON.stringify(mine.signups)).not.toContain('Ana');
    expect((await exportFor(ana)).json().signups).toEqual([
      expect.objectContaining({ shift: 'Sorting tins', status: 'taken' }),
    ]);
  });

  test('holds your own register of interests and when you confirmed it, not anyone else’s', async () => {
    const ana = await createActor('Ana');
    const bo = await createActor('Bo');
    const workspace = await createWorkspace(ana, 'Key Club');
    await turnOnOrganizationMode(ana, workspace.id);
    await addMember(ana, workspace.id, bo, 'MEMBER');
    const register = `/workspaces/${workspace.id}/interests`;
    const added = await request(register, {
      method: 'POST',
      actor: bo,
      payload: {
        kind: 'directorship',
        description: 'Trustee of a local food bank',
        since: '2024-05-01',
        watchFor: 'Northside Food Bank',
      },
    });
    expect(added.statusCode).toBe(201);
    expect((await request(`${register}/confirm`, { method: 'POST', actor: bo })).statusCode).toBe(
      200,
    );

    const mine = (await exportFor(bo)).json();
    expect(mine.interests).toEqual([
      expect.objectContaining({
        workspace: 'Key Club',
        kind: 'directorship',
        description: 'Trustee of a local food bank',
        since: '2024-05-01',
        watchFor: 'Northside Food Bank',
      }),
    ]);
    expect(mine.interestConfirmations).toEqual([
      { workspace: 'Key Club', confirmedAt: expect.any(String) },
    ]);
    const hers = (await exportFor(ana)).json();
    expect(hers.interests).toEqual([]);
    expect(hers.interestConfirmations).toEqual([]);
  });

  test('holds the documents you were asked to confirm and whether you did', async () => {
    const s = await office();
    expect((await ask(s, s.ana, { userIds: [s.ben.id], dueOn: '2099-01-31' })).statusCode).toBe(
      201,
    );
    expect((await act(s, s.ben, 'confirm')).statusCode).toBe(200);

    const mine = (await exportFor(s.ben)).json();
    expect(mine.documentConfirmations).toEqual([
      {
        workspace: expect.any(String),
        document: 'Staff handbook',
        askedAt: expect.any(String),
        dueOn: '2099-01-31',
        confirmedAt: expect.any(String),
        version: expect.stringMatching(/^[0-9a-f]{12}$/),
      },
    ]);
    expect(JSON.stringify(mine.documentConfirmations)).not.toContain('Ana');
    expect((await exportFor(s.ana)).json().documentConfirmations).toEqual([]);
  });

  test('names documents you wrote in only where you are still a member', async () => {
    const ana = await createActor('Ana');
    const bo = await createActor('Bo');
    const kept = await createWorkspace(ana, 'Studio');
    const left = await createWorkspace(bo, 'Agency');
    await addMember(bo, left.id, ana, 'MEMBER');
    const { ownerDb } = await getHarness();
    const [plan] = await ownerDb
      .insert(documents)
      .values({ workspaceId: kept.id, title: 'Plan', createdBy: ana.id })
      .returning();
    const [pitch] = await ownerDb
      .insert(documents)
      .values({ workspaceId: left.id, title: 'Secret pitch', createdBy: bo.id })
      .returning();
    await ownerDb.insert(documentAuthorCounts).values([
      {
        workspaceId: kept.id,
        documentId: plan!.id,
        userId: ana.id,
        day: '2026-12-20',
        inserted: 40,
        removed: 2,
      },
      {
        workspaceId: left.id,
        documentId: pitch!.id,
        userId: ana.id,
        day: '2026-12-21',
        inserted: 7,
        removed: 0,
      },
    ]);
    // Ana leaves the agency: her counts stay, its names do not come with them.
    await ownerDb
      .delete(workspaceMembers)
      .where(and(eq(workspaceMembers.workspaceId, left.id), eq(workspaceMembers.userId, ana.id)));

    const copy = await exportFor(ana);
    expect(copy.statusCode).toBe(200);
    const written = copy.json().documentWriting as Record<string, unknown>[];
    expect(written).toEqual(
      expect.arrayContaining([
        {
          workspaceId: kept.id,
          documentId: plan!.id,
          workspace: 'Studio',
          document: 'Plan',
          day: '2026-12-20',
          inserted: 40,
          removed: 2,
        },
        {
          workspaceId: left.id,
          documentId: pitch!.id,
          workspace: null,
          document: null,
          day: '2026-12-21',
          inserted: 7,
          removed: 0,
        },
      ]),
    );
    expect(written).toHaveLength(2);
    expect(copy.body).not.toContain('Secret pitch');
  });

  test('is recorded in your own trail', async () => {
    const ana = await createActor('Ana');
    expect((await exportFor(ana)).statusCode).toBe(200);
    const { ownerDb } = await getHarness();
    const events = await ownerDb
      .select({ type: accountEvents.eventType })
      .from(accountEvents)
      .where(eq(accountEvents.userId, ana.id));
    expect(events.map((e) => e.type)).toContain('auth.account_exported');
  });
});
