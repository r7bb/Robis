import { createHash, type KeyObject, randomBytes, timingSafeEqual, verify } from 'node:crypto';

/**
 * Signing in with another provider (Google, GitHub, a company's own
 * OpenID Connect sign-in): the parts that need no network and no database,
 * so each can be tested on its own. Node's crypto only; no library.
 *
 * The flow is the authorization code flow with PKCE (RFC 7636, S256), a
 * `state` that ties the answer to the browser that asked, and a `nonce`
 * that ties the ID token to this one sign-in. The ID token's signature is
 * checked here against the provider's published keys, with RS256 or ES256
 * only: `none` and the HMAC family are refused, as a token signed with a
 * shared secret proves nothing about who made it.
 */

/** A random value for a URL or a cookie: 32 bytes, base64url, 43 characters. */
export function randomUrlToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** The S256 challenge for a PKCE verifier (RFC 7636, section 4.2). */
export function pkceChallenge(verifier: string): string {
  return createHash('sha256').update(verifier, 'ascii').digest('base64url');
}

/** A fresh PKCE pair: the verifier is kept server-side, the challenge goes to the provider. */
export function newPkce(): { verifier: string; challenge: string } {
  const verifier = randomUrlToken();
  return { verifier, challenge: pkceChallenge(verifier) };
}

/**
 * Whether the `state` that came back is the one this browser was given,
 * compared in constant time. Empty or missing never matches.
 */
export function sameSecret(given: string | null | undefined, kept: string | null | undefined) {
  if (!given || !kept) return false;
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(kept).digest();
  return timingSafeEqual(a, b);
}

export type AuthorizationRequest = {
  clientId: string;
  /** Exactly as registered with the provider: compared there character for character. */
  redirectUri: string;
  scope: string;
  state: string;
  /** For OpenID Connect; GitHub has no ID token and takes none. */
  nonce?: string;
  codeChallenge: string;
  /**
   * Make the person sign in at the provider again, even when it remembers
   * them (`prompt=login`, `max_age=0`): for confirming it is you, where a
   * provider session left open in the same browser must not be enough.
   */
  signInAgain?: boolean;
};

/** Where to send the browser: the provider's page, asking for a code with PKCE. */
export function authorizationUrl(endpoint: string, ask: AuthorizationRequest): string {
  const url = new URL(endpoint);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', ask.clientId);
  url.searchParams.set('redirect_uri', ask.redirectUri);
  url.searchParams.set('scope', ask.scope);
  url.searchParams.set('state', ask.state);
  if (ask.nonce) url.searchParams.set('nonce', ask.nonce);
  url.searchParams.set('code_challenge', ask.codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  if (ask.signInAgain) {
    url.searchParams.set('prompt', 'login');
    url.searchParams.set('max_age', '0');
  }
  return url.toString();
}

/** The only signatures an ID token may carry. */
export const ID_TOKEN_ALGORITHMS = ['RS256', 'ES256'] as const;
export type IdTokenAlgorithm = (typeof ID_TOKEN_ALGORITHMS)[number];

/** Why an ID token was refused: logged, never shown, as one refusal covers all. */
export type IdTokenProblem =
  | 'malformed'
  | 'algorithm'
  | 'unknown_key'
  | 'signature'
  | 'issuer'
  | 'audience'
  | 'expired'
  | 'issued_in_future'
  | 'not_yet_valid'
  | 'nonce'
  | 'subject'
  /** Asked to sign in again, and the token does not say it happened just now. */
  | 'auth_time';

export class IdTokenRefused extends Error {
  constructor(readonly problem: IdTokenProblem) {
    super(`ID token refused: ${problem}`);
    this.name = 'IdTokenRefused';
  }
}

export type IdTokenClaims = {
  iss: string;
  sub: string;
  aud: string | string[];
  exp: number;
  iat: number;
  nonce?: string;
  /** When the person last signed in at the provider, in seconds. */
  auth_time?: number;
  email?: unknown;
  email_verified?: unknown;
  name?: unknown;
  [claim: string]: unknown;
};

export type IdTokenCheck = {
  /** The key for a `kid` (absent when the token names none), or null when there is none. */
  keyFor: (kid: string | undefined, alg: IdTokenAlgorithm) => Promise<KeyObject | null>;
  /** The issuers accepted: the provider's own spelling, exactly. */
  issuers: readonly string[];
  /** This server's client id at the provider. */
  audience: string;
  /** The nonce kept for this sign-in. */
  nonce: string;
  /** Now, in milliseconds; for tests. */
  now?: number;
  /** Clock difference allowed either way, in seconds. */
  skewSeconds?: number;
  /**
   * When set, the person must have signed in at the provider no longer ago
   * than this, in seconds, and the token must say when (`auth_time`).
   */
  maxAuthAgeSeconds?: number;
};

/** A minute either way: clocks drift, but not by much. */
export const ID_TOKEN_SKEW_SECONDS = 60;
const BASE64URL = /^[A-Za-z0-9_-]+$/;
/** Longer than any real ID token; anything bigger is refused before it is parsed. */
const MAX_TOKEN_LENGTH = 16_384;
const MAX_SUBJECT_LENGTH = 255;
const MIN_RSA_BITS = 2048;
/** The small clock difference allowed on how long ago someone signed in. */
const AUTH_AGE_SKEW_SECONDS = 15;

function jsonPart(part: string): Record<string, unknown> {
  if (!BASE64URL.test(part)) throw new IdTokenRefused('malformed');
  try {
    const value: unknown = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new IdTokenRefused('malformed');
    }
    return value as Record<string, unknown>;
  } catch {
    throw new IdTokenRefused('malformed');
  }
}

function isAlgorithm(value: unknown): value is IdTokenAlgorithm {
  return (ID_TOKEN_ALGORITHMS as readonly unknown[]).includes(value);
}

/** Whether a key is the kind its algorithm needs: RSA of 2048 bits or more, or P-256. */
export function keyFits(key: KeyObject, alg: IdTokenAlgorithm): boolean {
  if (key.type !== 'public') return false;
  if (alg === 'RS256') {
    return (
      key.asymmetricKeyType === 'rsa' &&
      (key.asymmetricKeyDetails?.modulusLength ?? 0) >= MIN_RSA_BITS
    );
  }
  return key.asymmetricKeyType === 'ec' && key.asymmetricKeyDetails?.namedCurve === 'prime256v1';
}

function signatureHolds(alg: IdTokenAlgorithm, key: KeyObject, data: string, signature: Buffer) {
  if (!keyFits(key, alg)) return false;
  const bytes = Buffer.from(data, 'ascii');
  try {
    if (alg === 'RS256') return verify('sha256', bytes, key, signature);
    // A JWS carries an ECDSA signature as r and s side by side, 64 bytes.
    if (signature.length !== 64) return false;
    return verify('sha256', bytes, { key, dsaEncoding: 'ieee-p1363' }, signature);
  } catch {
    return false;
  }
}

function audienceHolds(claims: Record<string, unknown>, audience: string): boolean {
  const { aud, azp } = claims;
  const list = Array.isArray(aud) ? aud : [aud];
  if (!list.every((entry) => typeof entry === 'string')) return false;
  if (!list.includes(audience)) return false;
  // Meant for several parties: the one it was issued to must be this one.
  if (list.length > 1 && azp !== audience) return false;
  return azp === undefined || azp === audience;
}

function timesHold(claims: Record<string, unknown>, nowSeconds: number, skew: number) {
  const { exp, iat, nbf } = claims;
  if (typeof exp !== 'number' || typeof iat !== 'number') throw new IdTokenRefused('malformed');
  if (nowSeconds > exp + skew) throw new IdTokenRefused('expired');
  if (iat > nowSeconds + skew) throw new IdTokenRefused('issued_in_future');
  if (nbf !== undefined && (typeof nbf !== 'number' || nbf > nowSeconds + skew)) {
    throw new IdTokenRefused('not_yet_valid');
  }
}

/**
 * When a fresh sign-in was asked for: the token must say when the person
 * signed in at the provider (`auth_time`), not in the future, and no
 * longer ago than allowed. Otherwise `auth_time` is not looked at.
 */
function authTimeHolds(
  claims: Record<string, unknown>,
  nowSeconds: number,
  skew: number,
  maxAge: number | undefined,
) {
  if (maxAge === undefined) return;
  const { auth_time: authTime } = claims;
  if (typeof authTime !== 'number' || !Number.isFinite(authTime)) {
    throw new IdTokenRefused('auth_time');
  }
  if (authTime > nowSeconds + skew) throw new IdTokenRefused('auth_time');
  if (nowSeconds - authTime > maxAge + AUTH_AGE_SKEW_SECONDS) {
    throw new IdTokenRefused('auth_time');
  }
}

/** The header and the payload, or a refusal when the token is not a JWS of the allowed kind. */
function partsOf(token: string) {
  if (token.length > MAX_TOKEN_LENGTH) throw new IdTokenRefused('malformed');
  const parts = token.split('.');
  if (parts.length !== 3) throw new IdTokenRefused('malformed');
  const [head, body, signature] = parts as [string, string, string];
  const header = jsonPart(head);
  // `none`, the HMAC family and anything else: refused before a key is looked at.
  if (!isAlgorithm(header.alg)) throw new IdTokenRefused('algorithm');
  // An extension this code does not know must not be ignored (RFC 7515, 4.1.11).
  if (header.crit !== undefined) throw new IdTokenRefused('malformed');
  if (header.kid !== undefined && typeof header.kid !== 'string') {
    throw new IdTokenRefused('malformed');
  }
  if (!BASE64URL.test(signature)) throw new IdTokenRefused('malformed');
  return {
    alg: header.alg,
    kid: header.kid as string | undefined,
    signed: `${head}.${body}`,
    signature: Buffer.from(signature, 'base64url'),
    claims: jsonPart(body),
  };
}

/**
 * Check an ID token in full and return its claims: the signature against
 * the provider's key, then who issued it, for whom, when, and for which
 * sign-in. Throws `IdTokenRefused` naming the first thing wrong.
 */
export async function verifyIdToken(token: string, check: IdTokenCheck): Promise<IdTokenClaims> {
  const { alg, kid, signed, signature, claims } = partsOf(token);
  const key = await check.keyFor(kid, alg);
  if (!key) throw new IdTokenRefused('unknown_key');
  if (!signatureHolds(alg, key, signed, signature)) throw new IdTokenRefused('signature');

  if (typeof claims.iss !== 'string' || !check.issuers.includes(claims.iss)) {
    throw new IdTokenRefused('issuer');
  }
  if (!audienceHolds(claims, check.audience)) throw new IdTokenRefused('audience');
  const now = Math.floor((check.now ?? Date.now()) / 1000);
  const skew = check.skewSeconds ?? ID_TOKEN_SKEW_SECONDS;
  timesHold(claims, now, skew);
  authTimeHolds(claims, now, skew, check.maxAuthAgeSeconds);
  if (typeof claims.nonce !== 'string' || !sameSecret(claims.nonce, check.nonce)) {
    throw new IdTokenRefused('nonce');
  }
  if (
    typeof claims.sub !== 'string' ||
    claims.sub.length === 0 ||
    claims.sub.length > MAX_SUBJECT_LENGTH
  ) {
    throw new IdTokenRefused('subject');
  }
  return claims as IdTokenClaims;
}

/** The longest address accepted, as everywhere else in Robis. */
const MAX_EMAIL_LENGTH = 254;
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** An address in the form accounts keep it (lowercased), or null when it is not one. */
export function cleanEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (email.length > MAX_EMAIL_LENGTH || !EMAIL_SHAPE.test(email)) return null;
  return email;
}

/**
 * The address an OpenID Connect provider vouches for, or null. Only an
 * address the provider says it has checked counts (`email_verified` true;
 * some providers send the string "true"): one it has not would let anyone
 * type a stranger's address there and arrive at the stranger's account.
 */
export function verifiedEmailOf(claims: Record<string, unknown>): string | null {
  const verified = claims.email_verified === true || claims.email_verified === 'true';
  return verified ? cleanEmail(claims.email) : null;
}

/** A name to suggest on the sign-up form, if the provider gave one. */
export function suggestedName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim().replace(/\s+/g, ' ').slice(0, 80);
  return name.length > 0 ? name : null;
}

/** One entry of GitHub's `GET /user/emails`. */
export type GithubEmail = { email?: unknown; primary?: unknown; verified?: unknown };

/**
 * The address to use from GitHub: the primary one, and only if GitHub has
 * verified it. Another verified address on the list is not taken instead:
 * the primary is the one the person chose as theirs.
 */
export function githubEmailOf(list: unknown): string | null {
  if (!Array.isArray(list)) return null;
  const primary = (list as GithubEmail[]).find(
    (entry) => typeof entry === 'object' && entry !== null && entry.primary === true,
  );
  if (primary?.verified !== true) return null;
  return cleanEmail(primary.email);
}
