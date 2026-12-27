import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { ideas, ideaVotes } from '@robis/database';
import { IDEAS_LISTED } from '@robis/shared';
import { closeHarness, getHarness, resetDatabase } from './harness.ts';
import {
  askForPass,
  board,
  change,
  longAgo,
  post,
  readPage,
  shownIdea,
  teamIdeas,
  teamPage,
  turnOn,
  vote,
  voterPass,
} from './ideas-harness.ts';

/**
 * The feedback page against vote stuffing and lost ideas: a vote needs a
 * pass the page gave, a few seconds to a day old; new votes are capped per
 * idea and per page in the hour; the team sees votes in the last day and
 * every idea newest first, a page at a time; and a page or idea that is not
 * there answers the same. The pass's signing and checks alone are in
 * ideas-pass.test.ts.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const HOUR_MS = 60 * 60_000;

/** `count` votes kept for an idea, as if cast `agoMs` ago, by voters made up for the test. */
async function votesFor(
  idea: { id: string },
  workspaceId: string,
  count: number,
  agoMs = 60_000,
  prefix = 'seed',
) {
  const { ownerDb } = await getHarness();
  const at = new Date(Date.now() - agoMs);
  await ownerDb.insert(ideaVotes).values(
    Array.from({ length: count }, (_, n) => ({
      ideaId: idea.id,
      workspaceId,
      voterHash: `${prefix}-${n}`,
      createdAt: at,
    })),
  );
}

describe('a voting pass', () => {
  test('the page gives one; it cannot vote at once, and a made-up one never can', async () => {
    const { token, idea } = await shownIdea();
    const given = await askForPass(token);
    expect(given.statusCode).toBe(200);
    expect(given.headers['cache-control']).toBe('no-store');
    const { pass } = given.json<{ pass: string }>();

    const tooSoon = await vote(token, idea.id, { pass, vote: true });
    expect(tooSoon.statusCode).toBe(403);
    expect(tooSoon.json<{ error: string }>().error).toBe('voter_pass_new');

    const [stamp, , mac] = pass.split('.');
    const madeUp = await vote(token, idea.id, {
      pass: `${stamp}.${'z'.repeat(22)}.${mac}`,
      vote: true,
    });
    expect(madeUp.statusCode).toBe(403);
    expect(madeUp.json<{ error: string }>().error).toBe('voter_pass_bad');

    const { ownerDb } = await getHarness();
    expect(await ownerDb.select().from(ideaVotes)).toHaveLength(0);
  });

  test('one page’s pass does not vote on another', async () => {
    const here = await shownIdea();
    const there = await shownIdea();
    const theirs = await voterPass(there.token, 'a');
    const refused = await vote(here.token, here.idea.id, { pass: theirs, vote: true });
    expect(refused.statusCode).toBe(403);
    expect(refused.json<{ error: string }>().error).toBe('voter_pass_bad');
  });

  test('handing on the last pass keeps its voter, so a browser stays one voter', async () => {
    const { token } = await shownIdea();
    const before = await voterPass(token, 'a');
    const next = (await askForPass(token, { previous: before })).json<{ pass: string }>().pass;
    expect(next.split('.')[1]).toBe('a'.repeat(22));
    expect(next).not.toBe(before);
    const fresh = (await askForPass(token)).json<{ pass: string }>().pass;
    expect(fresh.split('.')[1]).not.toBe('a'.repeat(22));
  });

  test('no pass for a page that is not on; one network takes a few, then waits', async () => {
    const { token } = await shownIdea();
    expect((await askForPass('k'.repeat(43))).statusCode).toBe(404);
    for (let n = 1; n < 20; n++) expect((await askForPass(token)).statusCode).toBe(200);
    expect((await askForPass(token)).statusCode).toBe(429);
  });
});

describe('caps on new votes', () => {
  test('an idea takes so many new votes an hour, then says so; older ones do not count', async () => {
    const { workspace, token, idea } = await shownIdea();
    await votesFor(idea, workspace.id, 30, 2 * HOUR_MS, 'old');
    const pass = await voterPass(token, 'a');
    expect((await vote(token, idea.id, { pass, vote: true })).statusCode).toBe(200);

    await votesFor(idea, workspace.id, 29, 60_000, 'new');
    const refused = await vote(token, idea.id, { pass: await voterPass(token, 'b'), vote: true });
    expect(refused.statusCode).toBe(429);
    expect(refused.json<{ message: string }>().message).toBe(
      'This idea has had a lot of votes in the last hour. Try again later.',
    );
    // A vote already in stands, and can still be taken back.
    expect((await vote(token, idea.id, { pass, vote: true })).json() as unknown).toEqual({
      votes: 60,
      voted: true,
    });
    expect((await vote(token, idea.id, { pass, vote: false })).json() as unknown).toEqual({
      votes: 59,
      voted: false,
    });
  });

  test('a page takes so many new votes an hour across its ideas', async () => {
    const { owner, workspace, base, token, idea } = await shownIdea();
    await votesFor(idea, workspace.id, 120);
    expect((await post(token, { title: 'Second', startedAt: longAgo() })).statusCode).toBe(201);
    const second = (await teamIdeas(owner, base)).find((row) => row.title === 'Second')!;
    expect((await change(owner, base, second.id, { state: 'public' })).statusCode).toBe(200);
    const refused = await vote(token, second.id, { pass: await voterPass(token, 'a'), vote: true });
    expect(refused.statusCode).toBe(429);
    expect(refused.json<{ message: string }>().message).toBe(
      'This page has had a lot of votes in the last hour. Try again later.',
    );
  });

  test('another page’s votes do not count against this one', async () => {
    const busy = await shownIdea();
    await votesFor(busy.idea, busy.workspace.id, 120);
    const calm = await shownIdea();
    const pass = await voterPass(calm.token, 'a');
    expect((await vote(calm.token, calm.idea.id, { pass, vote: true })).statusCode).toBe(200);
  });
});

describe('the team’s list', () => {
  test('shows votes in the last 24 hours beside all of them', async () => {
    const { owner, workspace, base, idea } = await shownIdea();
    await votesFor(idea, workspace.id, 4, 3 * 24 * HOUR_MS, 'old');
    await votesFor(idea, workspace.id, 3, HOUR_MS, 'new');
    const [row] = await teamIdeas(owner, base);
    expect(row).toMatchObject({ votes: 7, votesLastDay: 3 });
  });

  test('newest first whatever the votes, a page at a time, none lost or repeated', async () => {
    const { owner, workspace, project, base } = await board();
    await turnOn(owner, base);
    const { ownerDb } = await getHarness();
    const start = Date.now() - 10 * 24 * HOUR_MS;
    const total = IDEAS_LISTED + 7;
    const rows = await ownerDb
      .insert(ideas)
      .values(
        Array.from({ length: total }, (_, n) => ({
          workspaceId: workspace.id,
          projectId: project.id,
          title: `Idea ${n}`,
          // Pairs share a moment, so the id has to break the tie.
          createdAt: new Date(start + Math.floor(n / 2) * 60_000),
        })),
      )
      .returning({ id: ideas.id, title: ideas.title });
    // The oldest is the most wanted: it still waits its turn at the end.
    await votesFor(rows[0]!, workspace.id, 50);

    const first = await teamPage(owner, base);
    expect(first.ideas).toHaveLength(IDEAS_LISTED);
    expect(first.nextCursor).not.toBeNull();
    expect(first.ideas.map((row) => row.title)).not.toContain('Idea 0');
    expect(first.ideas.map((row) => row.title)).toContain(`Idea ${total - 1}`);
    const second = await teamPage(owner, base, first.nextCursor!);
    expect(second.nextCursor).toBeNull();
    expect(second.ideas.map((row) => row.title)).toContain('Idea 0');

    const seen = [...first.ideas, ...second.ideas];
    expect(new Set(seen.map((row) => row.id)).size).toBe(total);
    const times = seen.map((row) => new Date(row.createdAt).getTime());
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });

  test('a cursor from another board or a malformed one finds nothing or starts again', async () => {
    const here = await shownIdea();
    const there = await shownIdea();
    const theirs = Buffer.from(there.idea.id).toString('base64url');
    expect((await teamPage(here.owner, here.base, theirs)).ideas).toEqual([]);
    const restart = await teamPage(here.owner, here.base, 'not-a-cursor');
    expect(restart.ideas.map((row) => row.id)).toEqual([here.idea.id]);
  });
});

describe('not found', () => {
  test('a page that is not there and an idea not on a live page answer the same', async () => {
    const { token, idea } = await shownIdea();
    const pass = await voterPass(token, 'a');
    const answers = [
      await vote('k'.repeat(43), idea.id, { pass, vote: true }),
      await vote(token, '00000000-0000-4000-8000-000000000000', { pass, vote: true }),
      await vote(token, 'nope', { pass, vote: true }),
      await vote('k'.repeat(43), 'nope', { pass, vote: true }),
    ];
    for (const answer of answers) {
      expect(answer.statusCode).toBe(404);
      expect(answer.json() as unknown).toEqual(answers[0]!.json());
    }
  });
});

describe('reading a page', () => {
  test('one network reads so many a minute, so it cannot spend the page’s budget', async () => {
    const { token } = await shownIdea();
    for (let n = 0; n < 120; n++) expect((await readPage(token)).statusCode).toBe(200);
    expect((await readPage(token)).statusCode).toBe(429);
  });
});

describe('posting', () => {
  test('an email address in the words is refused, saying why', async () => {
    const { owner, base } = await board();
    const token = await turnOn(owner, base);
    for (const payload of [
      { title: 'Write to sam@example.com' },
      { title: 'Dark mode', details: 'Reach me at sam@example.com' },
    ]) {
      const refused = await post(token, { ...payload, startedAt: longAgo() });
      expect(refused.statusCode).toBe(400);
      expect(refused.body).toContain('Please leave contact details in the email box, not the idea');
    }
    const { ownerDb } = await getHarness();
    expect(await ownerDb.select().from(ideas)).toHaveLength(0);
  });
});
