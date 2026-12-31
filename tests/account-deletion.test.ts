import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  attachments,
  commentReactions,
  courseConsents,
  courseInstructors,
  courses,
  jobs,
  messageReactions,
  processErasureRequests,
  roomPolls,
  roomPollVotes,
  users,
} from '@robis/database';
import { and, eq, sql } from 'drizzle-orm';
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
} from './harness.ts';

/**
 * Deleting your own account (stage 1, item 10): confirmed with the
 * password, a clear choice for every workspace you alone own, your files
 * removed, and afterwards no table keeping your personal fields.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

function deleteAccount(actor: Actor, payload: unknown) {
  return request('/auth/me', { method: 'DELETE', actor, payload });
}

async function personalTrace(values: readonly string[]): Promise<string[]> {
  // Every text-like column of every table, searched for any of the values.
  const { ownerDb } = await getHarness();
  const columns = (await ownerDb.execute(sql`
    select table_name, column_name from information_schema.columns
    where table_schema = 'public'
      and data_type in ('text', 'character varying', 'jsonb', 'json')
      and table_name not like '%drizzle%'`)) as unknown as {
    table_name: string;
    column_name: string;
  }[];
  const found: string[] = [];
  for (const { table_name, column_name } of columns) {
    for (const value of values) {
      const rows = (await ownerDb.execute(
        sql`select count(*)::int as n from ${sql.identifier(table_name)}
            where ${sql.identifier(column_name)}::text ilike ${`%${value}%`}`,
      )) as unknown as { n: number }[];
      if (rows[0]!.n > 0) found.push(`${table_name}.${column_name} holds "${value}"`);
    }
  }
  return found;
}

describe('deleting your account', () => {
  test('asks for the password, and refuses a wrong one', async () => {
    const actor = await createActor('Leaving');
    const empty = await deleteAccount(actor, {});
    expect(empty.statusCode).toBe(403);
    expect(empty.json().error).toBe('password_required');
    const wrong = await deleteAccount(actor, { password: 'not the password', workspaces: [] });
    expect(wrong.statusCode).toBe(403);
    expect(wrong.json().error).toBe('password_incorrect');
    expect((await request('/auth/me', { actor })).statusCode).toBe(200);
  });

  test('needs a decision for every workspace you alone own', async () => {
    const actor = await createActor('Leaving');
    const workspace = await createWorkspace(actor, 'Mine');
    const response = await deleteAccount(actor, { password: ACTOR_PASSWORD, workspaces: [] });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({
      error: 'workspace_decision_needed',
      workspaces: [{ id: workspace.id, name: 'Mine' }],
    });
  });

  test('hands a workspace to a member, who becomes its owner', async () => {
    const actor = await createActor('Leaving');
    const heir = await createActor('Heir');
    const workspace = await createWorkspace(actor, 'Shared');
    await addMember(actor, workspace.id, heir, 'MEMBER');

    const stranger = await createActor('Stranger');
    const refused = await deleteAccount(actor, {
      password: ACTOR_PASSWORD,
      workspaces: [{ id: workspace.id, action: 'transfer', to: stranger.id }],
    });
    expect(refused.statusCode).toBe(400);

    const done = await deleteAccount(actor, {
      password: ACTOR_PASSWORD,
      workspaces: [{ id: workspace.id, action: 'transfer', to: heir.id }],
    });
    expect(done.statusCode).toBe(204);
    const mine = await request(`/workspaces/${workspace.id}`, { actor: heir });
    expect(mine.statusCode).toBe(200);
    expect(mine.json().workspace.role).toBe('OWNER');
  });

  test('deletes a workspace you choose to, with its files', async () => {
    const actor = await createActor('Leaving');
    const workspace = await createWorkspace(actor, 'Doomed');
    const { db } = await getHarness();
    const project = await createProject(actor, workspace.id);
    const issue = await request(`/workspaces/${workspace.id}/projects/${project.id}/issues`, {
      method: 'POST',
      actor,
      payload: { title: 'With a picture' },
    });
    await db.insert(attachments).values({
      workspaceId: workspace.id,
      issueId: issue.json().issue.id,
      storageKey: `test/${workspace.id}/file.png`,
      contentType: 'image/png',
      bytes: 10,
      width: 1,
      height: 1,
      uploaderId: actor.id,
    });

    const done = await deleteAccount(actor, {
      password: ACTOR_PASSWORD,
      workspaces: [{ id: workspace.id, action: 'delete' }],
    });
    expect(done.statusCode).toBe(204);
    const { ownerDb } = await getHarness();
    const left = await ownerDb.execute(sql`select 1 from workspaces where id = ${workspace.id}`);
    expect([...left]).toHaveLength(0);
    const purges = await ownerDb.select().from(jobs).where(eq(jobs.kind, 'storage.purge'));
    expect(JSON.stringify(purges)).toContain(`test/${workspace.id}/file.png`);
  });

  test('ends every session, and the account cannot sign in again', async () => {
    const actor = await createActor('Leaving');
    expect(
      (await deleteAccount(actor, { password: ACTOR_PASSWORD, workspaces: [] })).statusCode,
    ).toBe(204);
    expect((await request('/auth/me', { actor })).statusCode).toBe(401);
    const login = await request('/auth/login', {
      method: 'POST',
      payload: { email: actor.email, password: ACTOR_PASSWORD },
    });
    expect(login.statusCode).toBe(401);
  });

  test('keeps what you wrote in shared workspaces, under no name', async () => {
    const owner = await createActor('Owner');
    const actor = await createActor('Leaving');
    const workspace = await createWorkspace(owner);
    await addMember(owner, workspace.id, actor, 'MEMBER');
    const project = await createProject(owner, workspace.id);
    const issue = await request(`/workspaces/${workspace.id}/projects/${project.id}/issues`, {
      method: 'POST',
      actor,
      payload: { title: 'Written before leaving' },
    });
    expect(issue.statusCode).toBe(201);
    await request('/me/time-off', { method: 'PUT', actor, payload: { days: ['2027-01-08'] } });

    await deleteAccount(actor, { password: ACTOR_PASSWORD, workspaces: [] });
    const { ownerDb } = await getHarness();
    const [row] = await ownerDb.select().from(users).where(eq(users.id, actor.id));
    expect(row!.name).toBe('Deleted user');
    expect(row!.deletedAt).not.toBeNull();
    // Days away are theirs: emptied with the rest.
    expect(row!.timeOff).toEqual([]);
  });

  test('takes your reactions on comments and in chat with you', async () => {
    const owner = await createActor('Owner');
    const actor = await createActor('Leaving');
    const workspace = await createWorkspace(owner);
    await addMember(owner, workspace.id, actor, 'MEMBER');
    const base = `/workspaces/${workspace.id}`;
    const project = await createProject(owner, workspace.id);
    const issue = (
      await request(`${base}/projects/${project.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title: 'Reacted to' },
      })
    ).json().issue as { id: string };
    const comment = (
      await request(`${base}/issues/${issue.id}/comments`, {
        method: 'POST',
        actor: owner,
        payload: { body: 'Done on Friday' },
      })
    ).json().comment as { id: string };
    const channel = (
      await request(`${base}/channels`, { method: 'POST', actor: owner, payload: { name: 'team' } })
    ).json().channel as { id: string };
    const message = (
      await request(`${base}/channels/${channel.id}/messages`, {
        method: 'POST',
        actor: owner,
        payload: { body: 'Morning' },
      })
    ).json().message as { id: string };
    for (const url of [
      `${base}/comments/${comment.id}/reactions/ok`,
      `${base}/messages/${message.id}/reactions/ok`,
    ]) {
      expect((await request(url, { method: 'PUT', actor })).statusCode).toBe(200);
    }

    await deleteAccount(actor, { password: ACTOR_PASSWORD, workspaces: [] });
    const { ownerDb } = await getHarness();
    const left = [
      ...(await ownerDb
        .select()
        .from(commentReactions)
        .where(eq(commentReactions.userId, actor.id))),
      ...(await ownerDb
        .select()
        .from(messageReactions)
        .where(eq(messageReactions.userId, actor.id))),
    ];
    expect(left).toEqual([]);
  });

  test('takes your voice notes with you, files and all; your pictures and the words stay', async () => {
    const owner = await createActor('Owner');
    const actor = await createActor('Leaving');
    const workspace = await createWorkspace(owner);
    await addMember(owner, workspace.id, actor, 'MEMBER');
    const project = await createProject(owner, workspace.id);
    const issue = (
      await request(`/workspaces/${workspace.id}/projects/${project.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title: 'Talked about' },
      })
    ).json().issue as { id: string };
    const { db, ownerDb } = await getHarness();
    const file = (uploaderId: string, key: string, contentType: string) => ({
      workspaceId: workspace.id,
      issueId: issue.id,
      storageKey: `test/${workspace.id}/${key}`,
      contentType,
      bytes: 10,
      uploaderId,
      ...(contentType.startsWith('image/') ? { width: 1, height: 1 } : { name: `${key}` }),
    });
    await db
      .insert(attachments)
      .values([
        file(actor.id, 'mine.webm', 'audio/webm'),
        file(actor.id, 'mine.png', 'image/png'),
        file(owner.id, 'theirs.m4a', 'audio/mp4'),
      ]);

    await deleteAccount(actor, { password: ACTOR_PASSWORD, workspaces: [] });
    const left = await ownerDb
      .select({ key: attachments.storageKey })
      .from(attachments)
      .where(eq(attachments.issueId, issue.id));
    expect(left.map((row) => row.key).sort()).toEqual([
      `test/${workspace.id}/mine.png`,
      `test/${workspace.id}/theirs.m4a`,
    ]);
    const purges = JSON.stringify(
      await ownerDb.select().from(jobs).where(eq(jobs.kind, 'storage.purge')),
    );
    expect(purges).toContain(`test/${workspace.id}/mine.webm`);
    expect(purges).not.toContain('theirs.m4a');
  });

  test('takes your votes in room polls; a poll you started stays, as your messages do', async () => {
    const owner = await createActor('Owner');
    const actor = await createActor('Leaving');
    const workspace = await createWorkspace(owner);
    await addMember(owner, workspace.id, actor, 'MEMBER');
    const base = `/workspaces/${workspace.id}`;
    const channel = (
      await request(`${base}/channels`, { method: 'POST', actor: owner, payload: { name: 'team' } })
    ).json().channel as { id: string };
    const poll = async (by: Actor, question: string) => {
      const made = await request(`${base}/channels/${channel.id}/polls`, {
        method: 'POST',
        actor: by,
        payload: { question, options: ['Yes', 'No'] },
      });
      expect(made.statusCode).toBe(201);
      return made.json() as { message: { id: string }; poll: { options: { id: string }[] } };
    };
    const theirs = await poll(owner, 'Ship on Friday?');
    const mine = await poll(actor, 'Pizza or noodles?');
    const voted = await request(`${base}/messages/${theirs.message.id}/poll/vote`, {
      method: 'PUT',
      actor,
      payload: { optionIds: [theirs.poll.options[0]!.id] },
    });
    expect(voted.statusCode).toBe(200);

    await deleteAccount(actor, { password: ACTOR_PASSWORD, workspaces: [] });
    const { ownerDb } = await getHarness();
    expect(
      await ownerDb.select().from(roomPollVotes).where(eq(roomPollVotes.userId, actor.id)),
    ).toEqual([]);
    const kept = await ownerDb.select({ id: roomPolls.messageId }).from(roomPolls);
    expect(kept.map((row) => row.id).sort()).toEqual([theirs.message.id, mine.message.id].sort());
  });

  test('leaves no table keeping your personal fields, once the erasure has run', async () => {
    const owner = await createActor('Owner');
    const actor = await createActor('Zephyrine Quillfeather');
    const workspace = await createWorkspace(owner);
    await addMember(owner, workspace.id, actor, 'MEMBER');
    const { ownerDb, eraserDb } = await getHarness();
    const [before] = await ownerDb.select().from(users).where(eq(users.id, actor.id));

    expect(
      (await deleteAccount(actor, { password: ACTOR_PASSWORD, workspaces: [] })).statusCode,
    ).toBe(204);
    const processed = await processErasureRequests(eraserDb);
    expect(processed).toBe(1);

    expect(await personalTrace([before!.email, before!.name, before!.username])).toEqual([]);
  });
});

/*
 * Courses are gone from the app, but their tables keep the rows made while
 * they were (`account/course-leftovers.ts`): a person's own rows still go
 * with them.
 */
describe('rows left from courses', () => {
  test('deleting an account takes its answers and its place teaching; a course passes on or goes', async () => {
    const ines = await createActor('Ines');
    const cora = await createActor('Cora');
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner, 'Old course team');
    await addMember(owner, workspace.id, ines, 'MEMBER');
    const { ownerDb } = await getHarness();
    await ownerDb.insert(courseConsents).values([
      { workspaceId: workspace.id, userId: ines.id, answer: 'yes', version: '2026-12-27' },
      { workspaceId: workspace.id, userId: owner.id, answer: 'no', version: '2026-12-27' },
    ]);
    const [shared] = await ownerDb
      .insert(courses)
      .values({ name: 'Shared', term: 'Spring', createdBy: ines.id })
      .returning({ id: courses.id });
    const [alone] = await ownerDb
      .insert(courses)
      .values({ name: 'Alone', term: 'Spring', createdBy: ines.id })
      .returning({ id: courses.id });
    await ownerDb.insert(courseInstructors).values([
      { courseId: shared!.id, userId: ines.id, role: 'owner' },
      { courseId: shared!.id, userId: cora.id, role: 'instructor' },
      { courseId: alone!.id, userId: ines.id, role: 'owner' },
    ]);

    const gone = await deleteAccount(ines, { password: ACTOR_PASSWORD, workspaces: [] });
    expect(gone.statusCode).toBe(204);

    const answers = await ownerDb.select({ userId: courseConsents.userId }).from(courseConsents);
    expect(answers.map((row) => row.userId)).toEqual([owner.id]);
    expect(
      await ownerDb.select().from(courseInstructors).where(eq(courseInstructors.userId, ines.id)),
    ).toEqual([]);
    expect(await ownerDb.select().from(courses).where(eq(courses.id, alone!.id))).toEqual([]);
    const [heir] = await ownerDb
      .select({ role: courseInstructors.role })
      .from(courseInstructors)
      .where(
        and(eq(courseInstructors.courseId, shared!.id), eq(courseInstructors.userId, cora.id)),
      );
    expect(heir?.role).toBe('owner');
  });

  test('leaving a workspace takes your answer there, and nobody else’s', async () => {
    const owner = await createActor('Owner');
    const ada = await createActor('Ada');
    const workspace = await createWorkspace(owner, 'Old course team');
    await addMember(owner, workspace.id, ada, 'MEMBER');
    const { ownerDb } = await getHarness();
    await ownerDb.insert(courseConsents).values([
      { workspaceId: workspace.id, userId: ada.id, answer: 'yes', version: '2026-12-27' },
      { workspaceId: workspace.id, userId: owner.id, answer: 'yes', version: '2026-12-27' },
    ]);
    const left = await request(`/workspaces/${workspace.id}/members/me`, {
      method: 'DELETE',
      actor: ada,
    });
    expect([200, 204]).toContain(left.statusCode);
    const answers = await ownerDb.select({ userId: courseConsents.userId }).from(courseConsents);
    expect(answers.map((row) => row.userId)).toEqual([owner.id]);
  });
});
