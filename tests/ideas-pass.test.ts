import { describe, expect, test } from 'bun:test';
import { checkVoterPass, renewedVoter, signVoterPass, voterHash } from '@robis/api/idea-votes';
import {
  contracts,
  hasMailAddress,
  IDEA_PASS_LIFETIME_MS,
  IDEA_PASS_RENEW_MS,
  IDEA_PASS_WAIT_MS,
  IDEA_VOTER_PASS,
} from '@robis/shared';
import {
  ideaFieldErrors,
  PASSES_KEPT,
  passesFrom,
  passNeed,
  passWait,
  withPass,
} from '@robis/web/features/ideas/idea-checks.ts';

/**
 * A feedback page's voting pass, without a database: the API signs a
 * time-stamped pass naming the page, and takes it for a vote only while it
 * is a few seconds to a day old, so a script cannot become a crowd by
 * making up tokens. The browser keeps its pass and reuses it. Ideas with an
 * email address in their words are refused before they are sent. The
 * database half is ideas.test.ts.
 */

const page = { id: '11111111-1111-4111-8111-111111111111', voteSalt: 's'.repeat(43) };
const otherPage = { id: '22222222-2222-4222-8222-222222222222', voteSalt: 'o'.repeat(43) };
const voter = 'v'.repeat(22);
const issuedAt = Date.UTC(2026, 11, 26, 12);

describe('a voting pass', () => {
  test('has the shape the vote route takes, and holds no salt', () => {
    const pass = signVoterPass(page, voter, issuedAt);
    expect(pass).toMatch(IDEA_VOTER_PASS);
    expect(pass).not.toContain(page.voteSalt);
    expect(pass.length).toBeLessThanOrEqual(80);
  });

  test('is taken once a few seconds old, until a day old, and names its voter', () => {
    const pass = signVoterPass(page, voter, issuedAt);
    expect(checkVoterPass(page, pass, issuedAt + IDEA_PASS_WAIT_MS)).toEqual({ ok: true, voter });
    expect(checkVoterPass(page, pass, issuedAt + IDEA_PASS_LIFETIME_MS)).toEqual({
      ok: true,
      voter,
    });
  });

  test('is refused while too new, so a fresh one cannot vote at once', () => {
    const pass = signVoterPass(page, voter, issuedAt);
    expect(checkVoterPass(page, pass, issuedAt)).toEqual({ ok: false, reason: 'new' });
    expect(checkVoterPass(page, pass, issuedAt + IDEA_PASS_WAIT_MS - 1)).toEqual({
      ok: false,
      reason: 'new',
    });
    // Stamped ahead of the clock reads as too new, never as valid.
    expect(checkVoterPass(page, pass, issuedAt - 60_000)).toEqual({ ok: false, reason: 'new' });
  });

  test('is refused once more than a day old', () => {
    const pass = signVoterPass(page, voter, issuedAt);
    expect(checkVoterPass(page, pass, issuedAt + IDEA_PASS_LIFETIME_MS + 1)).toEqual({
      ok: false,
      reason: 'old',
    });
  });

  test('is refused when anything in it was changed', () => {
    const pass = signVoterPass(page, voter, issuedAt);
    const [stamp, who, mac] = pass.split('.') as [string, string, string];
    const later = issuedAt + IDEA_PASS_WAIT_MS;
    const bad = { ok: false, reason: 'bad' } as const;
    // Another voter, an older stamp (to dodge the wait), a changed signature.
    expect(checkVoterPass(page, `${stamp}.${'w'.repeat(22)}.${mac}`, later)).toEqual(bad);
    expect(
      checkVoterPass(page, `${(issuedAt - 60_000).toString(36)}.${who}.${mac}`, later),
    ).toEqual(bad);
    const flipped = `${mac[0] === 'A' ? 'B' : 'A'}${mac.slice(1)}`;
    expect(checkVoterPass(page, `${stamp}.${who}.${flipped}`, later)).toEqual(bad);
    // The same time written another way is not the pass that was given.
    expect(checkVoterPass(page, `0${stamp}.${who}.${mac}`, later)).toEqual(bad);
    expect(checkVoterPass(page, 'nonsense', later)).toEqual(bad);
    expect(checkVoterPass(page, '', later)).toEqual(bad);
  });

  test('from another page, or after its salt changed, is refused', () => {
    const pass = signVoterPass(otherPage, voter, issuedAt);
    const later = issuedAt + IDEA_PASS_WAIT_MS;
    expect(checkVoterPass(page, pass, later)).toEqual({ ok: false, reason: 'bad' });
    expect(
      checkVoterPass(
        { ...page, voteSalt: 'x'.repeat(43) },
        signVoterPass(page, voter, issuedAt),
        later,
      ),
    ).toEqual({
      ok: false,
      reason: 'bad',
    });
    // Same salt, another page id: still not this page's.
    expect(
      checkVoterPass(page, signVoterPass({ ...page, id: otherPage.id }, voter, issuedAt), later),
    ).toEqual({ ok: false, reason: 'bad' });
  });

  test('a vote is kept as the voter’s hash, never the pass or the voter', () => {
    const hash = voterHash(page.voteSalt, 'idea-1', voter);
    expect(hash).not.toContain(voter);
    expect(voterHash(page.voteSalt, 'idea-2', voter)).not.toBe(hash);
  });
});

describe('a new pass', () => {
  test('keeps the voter of one this page gave within the month, so a browser stays one voter', () => {
    const before = signVoterPass(page, voter, issuedAt);
    expect(renewedVoter(page, before, issuedAt + IDEA_PASS_LIFETIME_MS * 3)).toBe(voter);
    expect(renewedVoter(page, before, issuedAt + IDEA_PASS_RENEW_MS)).toBe(voter);
  });

  test('names a new random voter otherwise', () => {
    const fresh = renewedVoter(page, undefined, issuedAt);
    expect(fresh).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(renewedVoter(page, undefined, issuedAt)).not.toBe(fresh);
    const before = signVoterPass(page, voter, issuedAt);
    expect(renewedVoter(page, before, issuedAt + IDEA_PASS_RENEW_MS + 1)).not.toBe(voter);
    expect(renewedVoter(otherPage, before, issuedAt + 10_000)).not.toBe(voter);
    expect(renewedVoter(page, `${before}x`, issuedAt + 10_000)).not.toBe(voter);
  });
});

describe('what the vote and pass routes take', () => {
  test('a vote needs a pass of the right shape, not a made-up token', () => {
    const vote = contracts['ideas.vote'].body;
    const pass = signVoterPass(page, voter, issuedAt);
    expect(vote.safeParse({ pass, vote: true }).success).toBe(true);
    expect(vote.safeParse({ voter: 'a'.repeat(43), vote: true }).success).toBe(false);
    expect(vote.safeParse({ pass: 'a'.repeat(43), vote: true }).success).toBe(false);
    expect(vote.safeParse({ pass: `${pass}<`, vote: true }).success).toBe(false);
  });

  test('a pass may be asked for with the last one, or without', () => {
    const ask = contracts['ideas.pass'].body;
    expect(ask.safeParse({}).success).toBe(true);
    expect(ask.safeParse({ previous: signVoterPass(page, voter, issuedAt) }).success).toBe(true);
    expect(ask.safeParse({ previous: 'x'.repeat(500) }).success).toBe(false);
  });
});

describe('the pass this browser keeps', () => {
  const pass = signVoterPass(page, voter, issuedAt);
  const now = 1_000_000_000;

  test('is read back per page, dropping anything odd', () => {
    expect(passesFrom(null)).toEqual({});
    expect(passesFrom('not json')).toEqual({});
    expect(passesFrom('[1]')).toEqual({});
    expect(
      passesFrom(
        JSON.stringify({ a: { pass, at: 5 }, b: { pass: 'nope', at: 5 }, c: { pass, at: 'x' } }),
      ),
    ).toEqual({ a: { pass, at: 5 } });
  });

  test('is kept for a few pages at most, newest kept, as a new map', () => {
    let passes = {};
    for (let n = 0; n < PASSES_KEPT + 3; n += 1) {
      passes = withPass(passes, `page-${n}`, { pass, at: n });
    }
    const kept = Object.keys(passes);
    expect(kept).toHaveLength(PASSES_KEPT);
    expect(kept).toContain(`page-${PASSES_KEPT + 2}`);
    expect(kept).not.toContain('page-0');
    const before = { a: { pass, at: 1 } };
    withPass(before, 'b', { pass, at: 2 });
    expect(before).toEqual({ a: { pass, at: 1 } });
  });

  test('is asked for when missing, renewed near the end of its day, else used', () => {
    expect(passNeed(undefined, now)).toBe('fetch');
    expect(passNeed({ pass, at: now - 60_000 }, now)).toBe('ready');
    expect(passNeed({ pass, at: now - IDEA_PASS_LIFETIME_MS }, now)).toBe('renew');
    // A clock that went back: ask again rather than trust it.
    expect(passNeed({ pass, at: now + 60 * 60_000 }, now)).toBe('renew');
  });

  test('says how long to wait before a new pass can vote', () => {
    expect(passWait({ pass, at: now }, now)).toBeGreaterThanOrEqual(IDEA_PASS_WAIT_MS);
    expect(passWait({ pass, at: now - 2_000 }, now)).toBeLessThan(IDEA_PASS_WAIT_MS);
    expect(passWait({ pass, at: now - 60_000 }, now)).toBe(0);
  });
});

describe('an idea’s words', () => {
  const fields = { title: 'Dark mode', details: '', email: '' };

  test('an email address in the title or details is asked for in the email box instead', () => {
    expect(ideaFieldErrors({ ...fields, title: 'Write to sam@example.com' }).title).toBe(
      'ideasPage.emailInIdea',
    );
    expect(ideaFieldErrors({ ...fields, details: 'I am sam＠example．com' }).details).toBe(
      'ideasPage.emailInIdea',
    );
    expect(ideaFieldErrors({ ...fields, details: 'Ping @sam about it' })).toEqual({});
  });

  test('the API refuses the same, saying why', () => {
    const post = contracts['ideas.post'].body;
    const refused = post.safeParse({ title: 'Mail sam@example.com', startedAt: 1 });
    expect(refused.success).toBe(false);
    expect(refused.error?.issues[0]?.message).toBe(
      'Please leave contact details in the email box, not the idea',
    );
    expect(
      post.safeParse({ title: 'Dark mode', details: 'sam@example.com', startedAt: 1 }).success,
    ).toBe(false);
    expect(
      post.safeParse({ title: 'Dark mode', email: 'sam@example.com', startedAt: 1 }).success,
    ).toBe(true);
  });

  test('a mail address is found in any spelling the public checks fold', () => {
    expect(hasMailAddress('sam@example.com')).toBe(true);
    expect(hasMailAddress('sam＠example．com')).toBe(true);
    expect(hasMailAddress('sam at example dot com')).toBe(false);
    expect(hasMailAddress('@sam')).toBe(false);
  });
});
