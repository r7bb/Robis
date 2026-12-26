import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { documents, searchWorkspace } from '@robis/database';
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
 * Full-text search.
 *
 * The index is a stored generated column, so most of what is worth asserting
 * is that it stays in step with writes without anything having to remember to
 * update it -- and that a search cannot reach across a tenant boundary.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function workspaceWithIssues(titles: string[], descriptions: string[] = []) {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);

  for (const [index, title] of titles.entries()) {
    const description = descriptions[index];

    const response = await request(`/workspaces/${workspace.id}/projects/${project.id}/issues`, {
      method: 'POST',
      // Omit rather than send undefined/null: the schema accepts an absent
      // description, not a null one.
      payload: description ? { title, description } : { title },
      actor: owner,
    });

    // Failing loudly here matters: a silently rejected create makes a later
    // assertion fail for a reason that has nothing to do with search.
    if (response.statusCode !== 201) {
      throw new Error(`Seeding issue failed: ${response.statusCode} ${response.body}`);
    }
  }

  return { owner, workspace, project };
}

const search = async (actor: Actor, workspaceId: string, q: string) =>
  (await request(`/workspaces/${workspaceId}/search?q=${encodeURIComponent(q)}`, { actor })).json();

describe('finding things', () => {
  test('matches an issue title', async () => {
    const { owner, workspace } = await workspaceWithIssues([
      'Fix OAuth refresh token',
      'Update the changelog',
    ]);

    const { results } = await search(owner, workspace.id, 'oauth');

    expect(results).toHaveLength(1);
    expect(results[0].kind).toBe('issue');
    expect(results[0].title).toBe('Fix OAuth refresh token');
  });

  test('matches an issue description', async () => {
    const { owner, workspace } = await workspaceWithIssues(
      ['Something vague'],
      ['The Safari cookie jar drops the session'],
    );

    const { results } = await search(owner, workspace.id, 'safari');
    expect(results).toHaveLength(1);
    expect(results[0].title).toBe('Something vague');
  });

  /** English stemming is the reason to use a tsvector rather than LIKE. */
  test('stems, so a search finds other forms of the word', async () => {
    const { owner, workspace } = await workspaceWithIssues(['Running the migrations']);

    expect((await search(owner, workspace.id, 'run')).results).toHaveLength(1);
    expect((await search(owner, workspace.id, 'migrate')).results).toHaveLength(1);
  });

  test('is case-insensitive', async () => {
    const { owner, workspace } = await workspaceWithIssues(['Billing Settings Page']);

    expect((await search(owner, workspace.id, 'BILLING')).results).toHaveLength(1);
  });

  test('a title match outranks the same word in a description', async () => {
    const { owner, workspace } = await workspaceWithIssues(
      ['Buried mention', 'Deployment checklist'],
      ['We should think about deployment eventually'],
    );

    const { results } = await search(owner, workspace.id, 'deployment');

    expect(results).toHaveLength(2);
    // Weight A on the title is what produces this ordering.
    expect(results[0].title).toBe('Deployment checklist');
  });

  test('finds comments, and points at the issue holding them', async () => {
    const { owner, workspace, project } = await workspaceWithIssues(['Some issue']);

    const issue = (
      await request(`/workspaces/${workspace.id}/projects/${project.id}/issues`, {
        method: 'POST',
        payload: { title: 'Another issue' },
        actor: owner,
      })
    ).json().issue;

    await request(`/workspaces/${workspace.id}/issues/${issue.id}/comments`, {
      method: 'POST',
      payload: { body: 'This is blocked on the certificate rotation' },
      actor: owner,
    });

    const { results } = await search(owner, workspace.id, 'certificate');

    expect(results).toHaveLength(1);
    expect(results[0].kind).toBe('comment');
    expect(results[0].issueId).toBe(issue.id);
  });

  test('finds documents by title', async () => {
    const { db } = await getHarness();
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);

    await db.insert(documents).values({
      workspaceId: workspace.id,
      title: 'Authentication architecture',
      createdBy: owner.id,
    });

    const { results } = await search(owner, workspace.id, 'architecture');
    expect(results[0].kind).toBe('document');
  });

  test('finds documents by their rendered text', async () => {
    const { db } = await getHarness();
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);

    await db.insert(documents).values({
      workspaceId: workspace.id,
      title: 'Notes',
      searchText: 'We decided to use Postgres LISTEN NOTIFY for fan-out',
      createdBy: owner.id,
    });

    const { results } = await search(owner, workspace.id, 'fan-out');
    expect(results[0].title).toBe('Notes');
  });

  test('returns the excerpt as plain text pieces, the matches marked', async () => {
    const { owner, workspace } = await workspaceWithIssues(
      ['Investigate'],
      ['The refresh token expires far too early in production'],
    );

    const { results } = await search(owner, workspace.id, 'token');
    const parts = results[0].parts as { text: string; match: boolean }[];
    expect(parts.filter((p) => p.match).map((p) => p.text)).toEqual(['token']);
    // An excerpt around the match, in the text's own words.
    expect(parts.map((p) => p.text).join('')).toContain('refresh token expires');
  });

  test('text cannot fake a match, and is not decoded on its way out', async () => {
    const { owner, workspace } = await workspaceWithIssues(
      ['Odd description'],
      ['<mark>fake</mark> &amp; <b>bold</b> widget \u0002sneaky\u0003 end'],
    );

    const { results } = await search(owner, workspace.id, 'widget');
    const parts = results[0].parts as { text: string; match: boolean }[];
    expect(parts.filter((p) => p.match).map((p) => p.text)).toEqual(['widget']);
    // Postgres leaves tags out of an excerpt; what is written as `&amp;`
    // comes back as written, and the planted delimiters are gone.
    const text = parts.map((p) => p.text).join('');
    expect(text).toContain('fake');
    expect(text).toContain('&amp;');
    expect(text).toContain('sneaky');
    expect(text.includes('\u0002') || text.includes('\u0003')).toBe(false);
  });

  test('narrows to one kind, and takes a larger page', async () => {
    const { owner, workspace, project } = await workspaceWithIssues(
      ['Gamma ray report'],
      ['Gamma readings are off'],
    );
    const issue = (
      await request(`/workspaces/${workspace.id}/projects/${project.id}/issues?limit=1`, {
        actor: owner,
      })
    ).json().issues[0];
    await request(`/workspaces/${workspace.id}/issues/${issue.id}/comments`, {
      method: 'POST',
      actor: owner,
      payload: { body: 'Gamma again, see the logs' },
    });

    const all = await search(owner, workspace.id, 'gamma');
    expect(all.results.map((r: { kind: string }) => r.kind).sort()).toEqual(['comment', 'issue']);
    const onlyComments = (
      await request(`/workspaces/${workspace.id}/search?q=gamma&type=comment`, { actor: owner })
    ).json();
    expect(onlyComments.results.map((r: { kind: string }) => r.kind)).toEqual(['comment']);

    const bad = await request(`/workspaces/${workspace.id}/search?q=gamma&type=planet`, {
      actor: owner,
    });
    expect(bad.statusCode).toBe(400);
    const tooMany = await request(`/workspaces/${workspace.id}/search?q=gamma&limit=500`, {
      actor: owner,
    });
    expect(tooMany.statusCode).toBe(400);
  });

  test('an empty query returns nothing rather than everything', async () => {
    const { owner, workspace } = await workspaceWithIssues(['Anything']);

    expect((await search(owner, workspace.id, '')).results).toEqual([]);
    expect((await search(owner, workspace.id, '   ')).results).toEqual([]);
  });

  test('no matches is an empty list, not an error', async () => {
    const { owner, workspace } = await workspaceWithIssues(['Something']);

    const response = await request(`/workspaces/${workspace.id}/search?q=zzzznothing`, {
      actor: owner,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().results).toEqual([]);
  });

  /**
   * `websearch_to_tsquery` is used precisely so a user typing punctuation gets
   * no results rather than a 500 from a syntax error.
   */
  test('punctuation and operators do not blow up the query', async () => {
    const { owner, workspace } = await workspaceWithIssues(['Ordinary issue']);

    for (const query of ['&& ||', '!!!', '(((', 'a & b | c', "'quoted", ':*']) {
      const response = await request(
        `/workspaces/${workspace.id}/search?q=${encodeURIComponent(query)}`,
        { actor: owner },
      );
      expect(response.statusCode, query).toBe(200);
    }
  });

  test('quoted phrases match as a phrase', async () => {
    const { owner, workspace } = await workspaceWithIssues([
      'refresh token rotation',
      'token refresh is unrelated here',
    ]);

    const { results } = await search(owner, workspace.id, '"refresh token"');
    expect(results).toHaveLength(1);
    expect(results[0].title).toBe('refresh token rotation');
  });

  test('a leading minus excludes', async () => {
    const { owner, workspace } = await workspaceWithIssues(['deploy the api', 'deploy the worker']);

    const { results } = await search(owner, workspace.id, 'deploy -worker');
    expect(results).toHaveLength(1);
    expect(results[0].title).toBe('deploy the api');
  });
});

/**
 * The command palette (C2) searches on every pause in typing, so the word
 * still being typed has to find something: the last word matches as a
 * prefix. Only that word, and only when it is plain letters and digits.
 */
describe('as you type', () => {
  test('the last word matches as the start of a word', async () => {
    const { owner, workspace } = await workspaceWithIssues(['Deploy pipeline', 'Unrelated']);

    for (const query of ['pipe', 'Deploy pip', 'deplo']) {
      const { results } = await search(owner, workspace.id, query);
      expect(
        results.map((r: { title: string }) => r.title),
        query,
      ).toEqual(['Deploy pipeline']);
    }
  });

  test('only the last word: an earlier one must be whole', async () => {
    const { owner, workspace } = await workspaceWithIssues(['Deploy pipeline']);

    expect((await search(owner, workspace.id, 'dep pipeline')).results).toEqual([]);
  });

  test('a space after the word ends it', async () => {
    const { owner, workspace } = await workspaceWithIssues(['Deploy pipeline']);

    expect((await search(owner, workspace.id, 'pipe ')).results).toEqual([]);
  });

  test('not inside a quoted phrase, and never an exclusion', async () => {
    const { owner, workspace } = await workspaceWithIssues(['refresh token rotation']);

    // An open quote: the phrase is still being typed, and is a phrase.
    expect((await search(owner, workspace.id, '"refresh tok')).results).toEqual([]);
    // `-rot` excludes the word "rot", not every word starting with it.
    const { results } = await search(owner, workspace.id, 'refresh -rot');
    expect(results).toHaveLength(1);
  });

  test('the marked excerpt shows the word it matched', async () => {
    const { owner, workspace } = await workspaceWithIssues(
      ['Pipeline'],
      ['The pipeline stalls on large uploads'],
    );

    const [hit] = (await search(owner, workspace.id, 'stal')).results;
    expect(
      hit.parts.filter((p: { match: boolean }) => p.match).map((p: { text: string }) => p.text),
    ).toEqual(['stalls']);
  });

  test('anything else typed last is left to the ordinary parser', async () => {
    const { owner, workspace } = await workspaceWithIssues(['Ordinary issue']);

    for (const query of ["ordin'", 'ordin\\', 'ordin:*', 'ordin|', 'ordinary or']) {
      const response = await request(
        `/workspaces/${workspace.id}/search?q=${encodeURIComponent(query)}`,
        { actor: owner },
      );
      expect(response.statusCode, query).toBe(200);
    }
  });

  test('a word too short to narrow much must be whole', async () => {
    const { owner, workspace } = await workspaceWithIssues(['Deploy pipeline']);

    // Two letters would walk most of the index; three is where a prefix starts.
    expect((await search(owner, workspace.id, 'pi')).results).toEqual([]);
    expect((await search(owner, workspace.id, 'pip')).results).toHaveLength(1);
  });

  test('an "or" keeps its meaning', async () => {
    const { owner, workspace } = await workspaceWithIssues(['deploy the api', 'rotate the keys']);

    // Without a prefix the or stands; "rot" is not a whole word, so only the deploy matches.
    const { results } = await search(owner, workspace.id, 'deploy or rot');
    expect(results.map((r: { title: string }) => r.title)).toEqual(['deploy the api']);
  });

  test('a NUL in the query is dropped, not a server error', async () => {
    const { owner, workspace } = await workspaceWithIssues(['Deploy pipeline']);

    const response = await request(`/workspaces/${workspace.id}/search?q=deploy%00`, {
      actor: owner,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().results).toHaveLength(1);
  });
});

describe('the index stays in step', () => {
  /** A generated column is the reason there is nothing to remember here. */
  test('a new issue is findable immediately', async () => {
    const { owner, workspace, project } = await workspaceWithIssues([]);

    await request(`/workspaces/${workspace.id}/projects/${project.id}/issues`, {
      method: 'POST',
      payload: { title: 'Brand new thing' },
      actor: owner,
    });

    expect((await search(owner, workspace.id, 'brand new')).results).toHaveLength(1);
  });

  test('editing an issue updates what it matches', async () => {
    const { owner, workspace, project } = await workspaceWithIssues([]);

    const issue = (
      await request(`/workspaces/${workspace.id}/projects/${project.id}/issues`, {
        method: 'POST',
        payload: { title: 'Original wording' },
        actor: owner,
      })
    ).json().issue;

    await request(`/workspaces/${workspace.id}/issues/${issue.id}`, {
      method: 'PATCH',
      payload: { title: 'Completely different subject' },
      actor: owner,
    });

    expect((await search(owner, workspace.id, 'original')).results).toEqual([]);
    expect((await search(owner, workspace.id, 'subject')).results).toHaveLength(1);
  });

  test('a deleted issue stops matching', async () => {
    const { owner, workspace, project } = await workspaceWithIssues([]);

    const issue = (
      await request(`/workspaces/${workspace.id}/projects/${project.id}/issues`, {
        method: 'POST',
        payload: { title: 'Temporary' },
        actor: owner,
      })
    ).json().issue;

    await request(`/workspaces/${workspace.id}/issues/${issue.id}`, {
      method: 'DELETE',
      actor: owner,
    });

    expect((await search(owner, workspace.id, 'temporary')).results).toEqual([]);
  });
});

describe('search respects the tenant boundary', () => {
  /** The index must not be a side door around authorization. */
  test('results never cross into another workspace', async () => {
    const { db } = await getHarness();
    const alice = await createActor('Alice');
    const bob = await createActor('Bob');

    const alpha = await createWorkspace(alice, 'Alpha');
    const beta = await createWorkspace(bob, 'Beta');
    const betaProject = await createProject(bob, beta.id);

    await request(`/workspaces/${beta.id}/projects/${betaProject.id}/issues`, {
      method: 'POST',
      payload: { title: 'Confidential merger plans' },
      actor: bob,
    });

    // Bob can find it...
    expect((await search(bob, beta.id, 'merger')).results).toHaveLength(1);

    // ...Alice cannot, searching her own workspace...
    expect((await search(alice, alpha.id, 'merger')).results).toEqual([]);

    // ...and cannot reach it by pointing at Bob's workspace either.
    const trespass = await request(`/workspaces/${beta.id}/search?q=merger`, { actor: alice });
    expect(trespass.statusCode).toBe(404);

    // The underlying query is scoped too, not just the route.
    expect(await searchWorkspace(db, alpha.id, alice.id, 'merger')).toEqual([]);
  });

  test('searching requires a session', async () => {
    const { workspace } = await workspaceWithIssues(['Anything']);

    const response = await request(`/workspaces/${workspace.id}/search?q=anything`);
    expect(response.statusCode).toBe(401);
  });

  test('a guest can search, since they can read', async () => {
    const { owner, workspace } = await workspaceWithIssues(['Readable by all']);
    const guest = await createActor('Guest');

    await addMember(owner, workspace.id, guest, 'GUEST');

    expect((await search(guest, workspace.id, 'readable')).results).toHaveLength(1);
  });
});
