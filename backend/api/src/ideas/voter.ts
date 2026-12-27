import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  IDEA_PASS_LIFETIME_MS,
  IDEA_PASS_RENEW_MS,
  IDEA_PASS_WAIT_MS,
  IDEA_VOTER_PASS,
} from '@robis/shared';

/**
 * A vote as it is kept: a hash of the page's secret salt, the idea and the
 * voter id from the browser's pass. Without the salt, which never leaves the
 * API, a voter id cannot be tried against the table; with the idea in it,
 * one browser's votes on two ideas do not match each other. Nothing about
 * the person or their network goes in.
 */
export function voterHash(salt: string, ideaId: string, voter: string): string {
  return createHash('sha256').update(`${salt}|${ideaId}|${voter}`).digest('base64url');
}

/** A rate bucket for a network that never holds the network itself. */
export function networkBucket(network: string): string {
  return createHash('sha256').update(network).digest('base64url').slice(0, 22);
}

/** The page a pass is for: its id, and the secret salt its signing key comes from. */
export type PassPage = { id: string; voteSalt: string };

/** What a pass says once checked: its voter, or why it was refused. */
export type PassVerdict =
  | { ok: true; voter: string }
  | { ok: false; reason: 'bad' | 'new' | 'old' };

/** The page's signing key: from its salt, so it changes with it and never leaves the API either. */
const passKey = (page: PassPage) =>
  createHmac('sha256', page.voteSalt).update('robis idea voter pass v1').digest();

const passMac = (page: PassPage, issuedAt: number, voter: string) =>
  createHmac('sha256', passKey(page)).update(`${page.id}|${issuedAt}|${voter}`).digest('base64url');

/** A random voter id: 16 bytes, base64url. */
function newVoterId(): string {
  return randomBytes(16).toString('base64url');
}

/**
 * A browser's voting pass: when it was made, its voter and a signature over
 * both and the page, so it cannot be made up, moved to another page or
 * backdated to skip the wait.
 */
export function signVoterPass(page: PassPage, voter: string, issuedAt: number): string {
  return `${issuedAt.toString(36)}.${voter}.${passMac(page, issuedAt, voter)}`;
}

/** What a pass holds if this page signed it exactly as given, else null. Its age is not checked. */
function openVoterPass(page: PassPage, pass: string): { voter: string; issuedAt: number } | null {
  if (!IDEA_VOTER_PASS.test(pass)) return null;
  const [stamp = '', voter = '', mac = ''] = pass.split('.');
  const issuedAt = Number.parseInt(stamp, 36);
  if (!Number.isSafeInteger(issuedAt) || issuedAt.toString(36) !== stamp) return null;
  const expected = Buffer.from(passMac(page, issuedAt, voter));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return { voter, issuedAt };
}

/**
 * Whether a pass may vote now: this page's, untouched, at least a few
 * seconds old and at most a day. One stamped ahead of the clock reads as
 * too new.
 */
export function checkVoterPass(page: PassPage, pass: string, now: number): PassVerdict {
  const opened = openVoterPass(page, pass);
  if (!opened) return { ok: false, reason: 'bad' };
  const age = now - opened.issuedAt;
  if (age < IDEA_PASS_WAIT_MS) return { ok: false, reason: 'new' };
  if (age > IDEA_PASS_LIFETIME_MS) return { ok: false, reason: 'old' };
  return { ok: true, voter: opened.voter };
}

/**
 * The voter a new pass names: the one in the browser's last pass, if this
 * page gave it within the month, so a browser that comes back stays one
 * voter; else a new random one.
 */
export function renewedVoter(page: PassPage, previous: string | undefined, now: number): string {
  const opened = previous ? openVoterPass(page, previous) : null;
  if (opened && now - opened.issuedAt <= IDEA_PASS_RENEW_MS) return opened.voter;
  return newVoterId();
}
