import { describe, expect, test } from 'bun:test';
import { networkBucket, voterHash } from '@robis/api/idea-votes';
import { loggableUrl } from '@robis/api/tracing';
import {
  contracts,
  IDEA_FOOTER,
  ideaDescription,
  ideaShipped,
  ideasPagePath,
  issueKeyParts,
  publicIdeaOrder,
} from '@robis/shared';
import {
  ideaBody,
  ideaFailure,
  ideaFieldErrors,
  storedVoter,
  VOTED_KEPT,
  votedIds,
  voterTokenFrom,
  withVote,
} from '@robis/web/features/ideas/idea-checks.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';

/**
 * The feedback page's rules without a database: when an idea has shipped,
 * the public order, issue keys, what an idea files, the checks on what is
 * posted, how a vote is kept and remembered, and what the logs and the
 * trail say. The database half is ideas.test.ts.
 */

describe('when an idea has shipped', () => {
  test('its issue is done, or the issue it was marked a copy of is', () => {
    expect(ideaShipped({ status: 'DONE', duplicateOfStatus: null })).toBe(true);
    expect(ideaShipped({ status: 'IN_PROGRESS', duplicateOfStatus: null })).toBe(false);
    // A copy is closed as Cancelled; the one it copies decides.
    expect(ideaShipped({ status: 'CANCELED', duplicateOfStatus: 'DONE' })).toBe(true);
    expect(ideaShipped({ status: 'CANCELED', duplicateOfStatus: 'TODO' })).toBe(false);
    expect(ideaShipped({ status: 'CANCELED', duplicateOfStatus: null })).toBe(false);
  });

  test('without an issue, or once it is gone, it has not', () => {
    expect(ideaShipped({ status: null, duplicateOfStatus: null })).toBe(false);
    expect(ideaShipped({ status: null, duplicateOfStatus: 'DONE' })).toBe(false);
  });
});

describe('the public order', () => {
  const idea = (id: string, votes: number, shipped: boolean, day: number) => ({
    id,
    votes,
    shipped,
    createdAt: new Date(Date.UTC(2026, 11, day)),
  });

  test('ideas still to come first, the most votes first, then the newest', () => {
    const ideas = [
      idea('old-few', 1, false, 1),
      idea('shipped-many', 50, true, 2),
      idea('many', 9, false, 3),
      idea('new-few', 1, false, 4),
    ];
    expect(publicIdeaOrder(ideas).map((i) => i.id)).toEqual([
      'many',
      'new-few',
      'old-few',
      'shipped-many',
    ]);
  });

  test('leaves the list it was given as it was', () => {
    const ideas = [idea('a', 1, false, 1), idea('b', 2, false, 2)];
    const before = ideas.map((i) => i.id);
    publicIdeaOrder(ideas);
    expect(ideas.map((i) => i.id)).toEqual(before);
  });
});

describe('issue keys', () => {
  test('read whatever their case and spaces', () => {
    expect(issueKeyParts(' web-12 ')).toEqual({ key: 'WEB', number: 12 });
    expect(issueKeyParts('A1-7')).toEqual({ key: 'A1', number: 7 });
  });

  test('refuse anything that is not one', () => {
    for (const text of ['', 'WEB', 'WEB-', '-12', 'WEB-0', '1WEB-2', 'WEB-12-3', 'WE B-2']) {
      expect(issueKeyParts(text)).toBeNull();
    }
  });
});

describe('what an idea files', () => {
  test('its details and a line saying where it came from, never an address', () => {
    expect(ideaDescription('  For late nights.  ')).toBe(`For late nights.\n\n${IDEA_FOOTER}`);
    expect(ideaDescription('')).toBe(IDEA_FOOTER);
  });

  test('the page lives under /f/', () => {
    expect(ideasPagePath('abc')).toBe('/f/abc');
  });
});

describe('what the API takes', () => {
  const post = contracts['ideas.post'].body;
  const vote = contracts['ideas.vote'].body;
  const update = contracts['ideas.updateIdea'].body;

  test('a title on one line, without hidden characters, within its limit', () => {
    const parsed = post.parse({ title: '  Dark\n\nmode​ ', startedAt: 1 });
    expect(parsed.title).toBe('Dark mode');
    expect(post.safeParse({ title: ' \n ', startedAt: 1 }).success).toBe(false);
    expect(post.safeParse({ title: 'x'.repeat(121), startedAt: 1 }).success).toBe(false);
    expect(post.safeParse({ title: 'x'.repeat(120), startedAt: 1 }).success).toBe(true);
  });

  test('details within their limit, an email that is one, a start time', () => {
    expect(post.safeParse({ title: 'A', details: 'x'.repeat(2001), startedAt: 1 }).success).toBe(
      false,
    );
    expect(post.safeParse({ title: 'A', email: 'nope', startedAt: 1 }).success).toBe(false);
    expect(
      post.safeParse({ title: 'A', email: ' sam@example.com ', startedAt: 1 }).data?.email,
    ).toBe('sam@example.com');
    expect(post.safeParse({ title: 'A' }).success).toBe(false);
  });

  test('a vote needs a token of the right shape', () => {
    expect(vote.safeParse({ voter: 'a'.repeat(43), vote: true }).success).toBe(true);
    expect(vote.safeParse({ voter: 'a'.repeat(42), vote: true }).success).toBe(false);
    expect(vote.safeParse({ voter: `${'a'.repeat(42)}<`, vote: true }).success).toBe(false);
  });

  test('a change says what to change, and only shows or hides', () => {
    expect(update.safeParse({}).success).toBe(false);
    expect(update.safeParse({ state: 'unreviewed' }).success).toBe(false);
    expect(update.safeParse({ state: 'public' }).success).toBe(true);
    expect(update.safeParse({ issueKey: null }).success).toBe(true);
  });
});

describe('how a vote is kept', () => {
  const salt = 's'.repeat(43);
  const token = 't'.repeat(43);

  test('the same browser and idea always give the same hash, which holds no token', () => {
    const hash = voterHash(salt, 'idea-1', token);
    expect(voterHash(salt, 'idea-1', token)).toBe(hash);
    expect(hash).not.toContain(token);
    expect(hash).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  test('another idea or another page gives another hash, so votes cannot be matched up', () => {
    const hash = voterHash(salt, 'idea-1', token);
    expect(voterHash(salt, 'idea-2', token)).not.toBe(hash);
    expect(voterHash('x'.repeat(43), 'idea-1', token)).not.toBe(hash);
  });

  test('a network is counted under a hash, never as itself', () => {
    const bucket = networkBucket('203.0.113.7');
    expect(bucket).not.toContain('203');
    expect(networkBucket('203.0.113.7')).toBe(bucket);
    expect(networkBucket('203.0.113.8')).not.toBe(bucket);
  });
});

describe('the page’s own checks', () => {
  const fields = { title: 'Dark mode', details: '', email: '' };

  test('a missing or long title, long details and a bad email are named', () => {
    expect(ideaFieldErrors(fields)).toEqual({});
    expect(ideaFieldErrors({ ...fields, title: '  ' })).toEqual({
      title: 'ideasPage.titleMissing',
    });
    expect(ideaFieldErrors({ ...fields, title: 'x'.repeat(121) }).title).toBe(
      'ideasPage.titleLong',
    );
    expect(ideaFieldErrors({ ...fields, details: 'x'.repeat(2001) }).details).toBe(
      'ideasPage.detailsLong',
    );
    expect(ideaFieldErrors({ ...fields, email: 'sam@' }).email).toBe('ideasPage.emailBad');
    expect(ideaFieldErrors({ ...fields, email: 'sam@example.com' })).toEqual({});
  });

  test('sends only what was filled in', () => {
    expect(ideaBody(fields, { website: '', startedAt: 5 })).toEqual({
      title: 'Dark mode',
      startedAt: 5,
    });
    expect(
      ideaBody(
        { title: ' A ', details: ' B ', email: ' c@d.e ' },
        { website: 'spam', startedAt: 5 },
      ),
    ).toEqual({ title: 'A', details: 'B', email: 'c@d.e', website: 'spam', startedAt: 5 });
  });

  test('says why something did not go', () => {
    expect(ideaFailure(429)).toBe('ideasPage.busy');
    expect(ideaFailure(404)).toBe('ideasPage.closed');
    expect(ideaFailure(400)).toBe('ideasPage.invalid');
    expect(ideaFailure(null)).toBe('ideasPage.offline');
    expect(ideaFailure(500)).toBe('ideasPage.offline');
  });
});

describe('what the browser remembers', () => {
  test('its token is 32 random bytes the API takes, and a stored one is used only if whole', () => {
    const token = voterTokenFrom(new Uint8Array(32).fill(255));
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(storedVoter(token)).toBe(token);
    expect(storedVoter('short')).toBeNull();
    expect(storedVoter(null)).toBeNull();
  });

  test('the ideas it voted for, from storage, dropping anything odd', () => {
    expect(votedIds(null)).toEqual([]);
    expect(votedIds('not json')).toEqual([]);
    expect(votedIds('{"a":1}')).toEqual([]);
    expect(votedIds('["a", 2, "b"]')).toEqual(['a', 'b']);
  });

  test('a vote added or taken off makes a new list, the oldest forgotten past the limit', () => {
    const before = ['a', 'b'];
    expect(withVote(before, 'c', true)).toEqual(['a', 'b', 'c']);
    expect(withVote(before, 'a', false)).toEqual(['b']);
    expect(withVote(before, 'a', true)).toEqual(['b', 'a']);
    expect(before).toEqual(['a', 'b']);
    const full = Array.from({ length: VOTED_KEPT }, (_, n) => `id-${n}`);
    const next = withVote(full, 'new', true);
    expect(next).toHaveLength(VOTED_KEPT);
    expect(next.at(-1)).toBe('new');
    expect(next[0]).toBe('id-1');
  });
});

describe('logs and the trail', () => {
  test('a page’s address never reaches the logs', () => {
    const token = 'k'.repeat(43);
    expect(loggableUrl(`/public/feedback/${token}`)).toBe('/public/feedback/[token]');
    expect(loggableUrl(`/public/feedback/${token}/ideas/x/vote`)).toBe(
      '/public/feedback/[token]/ideas/x/vote',
    );
  });

  test('each change reads as a sentence, with its board', () => {
    expect(describeEvent('idea_page.enabled', { name: 'Support' })).toBe(
      'turned on the feedback page for Support',
    );
    expect(describeEvent('idea.shown', {})).toBe('showed an idea on the feedback page');
    expect(describeEvent('idea.email_forgotten', { cleared: 2 })).toBe(
      'removed an email address from the feedback ideas',
    );
  });
});
