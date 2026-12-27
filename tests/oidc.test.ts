import { describe, expect, test } from 'bun:test';
import { createHmac, generateKeyPairSync, type KeyObject, sign, type webcrypto } from 'node:crypto';
import {
  authorizationUrl,
  DiscoveryRefused,
  githubEmailOf,
  type IdTokenProblem,
  IdTokenRefused,
  isInsideHost,
  JWKS_REFETCH_MS,
  JWKS_TTL_MS,
  JwksCache,
  newPkce,
  pkceChallenge,
  readDiscovery,
  sameSecret,
  verifiedEmailOf,
  verifyIdToken,
} from '@robis/auth';

/**
 * Signing in with another provider: PKCE, state and nonce, and the ID
 * token checked in full against keys made here, never fetched.
 */

const ISSUER = 'https://id.example.com';
const CLIENT = 'robis-client';
const NONCE = 'nonce-kept-for-this-sign-in';
const NOW = Date.UTC(2026, 11, 26, 12, 0, 0);
const NOW_S = Math.floor(NOW / 1000);

const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const other = generateKeyPairSync('rsa', { modulusLength: 2048 });

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

type Header = { alg: string; kid?: string; [key: string]: unknown };

function jwt(header: Header, claims: Record<string, unknown>, key: KeyObject | null) {
  const signed = `${b64(header)}.${b64(claims)}`;
  if (!key) return `${signed}.`;
  const signature =
    header.alg === 'ES256'
      ? sign('sha256', Buffer.from(signed), { key, dsaEncoding: 'ieee-p1363' })
      : sign('sha256', Buffer.from(signed), key);
  return `${signed}.${signature.toString('base64url')}`;
}

function claims(overrides: Record<string, unknown> = {}) {
  return {
    iss: ISSUER,
    aud: CLIENT,
    sub: 'person-1',
    iat: NOW_S - 10,
    exp: NOW_S + 300,
    nonce: NONCE,
    email: 'Ada@Example.com',
    email_verified: true,
    ...overrides,
  };
}

/** The provider's keys, by kid: the RSA one as `r1`, the P-256 one as `e1`. */
const KEYS: Record<string, KeyObject> = { r1: rsa.publicKey, e1: ec.publicKey };

function check(token: string, overrides: Partial<Parameters<typeof verifyIdToken>[1]> = {}) {
  return verifyIdToken(token, {
    keyFor: async (kid) => (kid ? (KEYS[kid] ?? null) : null),
    issuers: [ISSUER],
    audience: CLIENT,
    nonce: NONCE,
    now: NOW,
    ...overrides,
  });
}

async function problemOf(attempt: Promise<unknown>): Promise<IdTokenProblem | 'accepted'> {
  try {
    await attempt;
    return 'accepted';
  } catch (error) {
    if (error instanceof IdTokenRefused) return error.problem;
    throw error;
  }
}

describe('PKCE', () => {
  test('the S256 challenge matches the example in RFC 7636', () => {
    expect(pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });

  test('each pair is new, 43 characters, and its challenge is of its verifier', () => {
    const first = newPkce();
    const second = newPkce();
    expect(first.verifier).toHaveLength(43);
    expect(first.verifier).not.toBe(second.verifier);
    expect(first.challenge).toBe(pkceChallenge(first.verifier));
  });

  test('the provider is asked for a code with S256 and the exact return address', () => {
    const url = new URL(
      authorizationUrl('https://id.example.com/authorize?prompt=select_account', {
        clientId: CLIENT,
        redirectUri: 'https://robis.example/api/auth/providers/oidc/callback',
        scope: 'openid email profile',
        state: 'the-state',
        nonce: NONCE,
        codeChallenge: 'the-challenge',
      }),
    );
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('redirect_uri')).toBe(
      'https://robis.example/api/auth/providers/oidc/callback',
    );
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('code_challenge')).toBe('the-challenge');
    expect(url.searchParams.get('state')).toBe('the-state');
    expect(url.searchParams.get('nonce')).toBe(NONCE);
    // What the endpoint already carried is kept.
    expect(url.searchParams.get('prompt')).toBe('select_account');
  });

  test('without a nonce (GitHub) none is sent', () => {
    const url = new URL(
      authorizationUrl('https://github.com/login/oauth/authorize', {
        clientId: CLIENT,
        redirectUri: 'https://robis.example/cb',
        scope: 'read:user user:email',
        state: 's',
        codeChallenge: 'c',
      }),
    );
    expect(url.searchParams.has('nonce')).toBe(false);
  });

  test('asks the person to sign in again only when told to', () => {
    const ask = {
      clientId: CLIENT,
      redirectUri: 'https://robis.example/cb',
      scope: 'openid email',
      state: 's',
      nonce: NONCE,
      codeChallenge: 'c',
    };
    const usual = new URL(authorizationUrl('https://id.example.com/authorize', ask));
    expect(usual.searchParams.has('prompt')).toBe(false);
    expect(usual.searchParams.has('max_age')).toBe(false);

    const again = new URL(
      authorizationUrl('https://id.example.com/authorize?prompt=select_account', {
        ...ask,
        signInAgain: true,
      }),
    );
    // Not a remembered session, nor one picked from a list: a fresh sign-in.
    expect(again.searchParams.get('prompt')).toBe('login');
    expect(again.searchParams.get('max_age')).toBe('0');
  });
});

describe('state and nonce', () => {
  test('match only the value kept, and never an empty or missing one', () => {
    expect(sameSecret('abc', 'abc')).toBe(true);
    expect(sameSecret('abc', 'abd')).toBe(false);
    expect(sameSecret('abc', 'abcd')).toBe(false);
    expect(sameSecret('', '')).toBe(false);
    expect(sameSecret(undefined, 'abc')).toBe(false);
    expect(sameSecret('abc', null)).toBe(false);
  });
});

describe('an ID token', () => {
  test('signed with RS256 by a known key, for us, in time, is accepted', async () => {
    const accepted = await check(jwt({ alg: 'RS256', kid: 'r1' }, claims(), rsa.privateKey));
    expect(accepted.sub).toBe('person-1');
  });

  test('signed with ES256 by a known key is accepted', async () => {
    const accepted = await check(jwt({ alg: 'ES256', kid: 'e1' }, claims(), ec.privateKey));
    expect(accepted.sub).toBe('person-1');
  });

  test('for another client is refused', async () => {
    const token = jwt({ alg: 'RS256', kid: 'r1' }, claims({ aud: 'someone-else' }), rsa.privateKey);
    expect(await problemOf(check(token))).toBe('audience');
  });

  test('for several parties is accepted only when issued to us', async () => {
    const both = claims({ aud: ['someone-else', CLIENT] });
    const theirs = jwt(
      { alg: 'RS256', kid: 'r1' },
      { ...both, azp: 'someone-else' },
      rsa.privateKey,
    );
    const ours = jwt({ alg: 'RS256', kid: 'r1' }, { ...both, azp: CLIENT }, rsa.privateKey);
    expect(await problemOf(check(theirs))).toBe('audience');
    expect(await problemOf(check(jwt({ alg: 'RS256', kid: 'r1' }, both, rsa.privateKey)))).toBe(
      'audience',
    );
    expect(await problemOf(check(ours))).toBe('accepted');
  });

  test('from another issuer is refused', async () => {
    const token = jwt(
      { alg: 'RS256', kid: 'r1' },
      claims({ iss: 'https://evil.example' }),
      rsa.privateKey,
    );
    expect(await problemOf(check(token))).toBe('issuer');
  });

  test('past its time, beyond the minute allowed, is refused; within it, accepted', async () => {
    const late = jwt({ alg: 'RS256', kid: 'r1' }, claims({ exp: NOW_S - 61 }), rsa.privateKey);
    const justIn = jwt({ alg: 'RS256', kid: 'r1' }, claims({ exp: NOW_S - 30 }), rsa.privateKey);
    expect(await problemOf(check(late))).toBe('expired');
    expect(await problemOf(check(justIn))).toBe('accepted');
  });

  test('issued in the future, or not valid yet, is refused', async () => {
    const future = jwt({ alg: 'RS256', kid: 'r1' }, claims({ iat: NOW_S + 600 }), rsa.privateKey);
    const notYet = jwt({ alg: 'RS256', kid: 'r1' }, claims({ nbf: NOW_S + 600 }), rsa.privateKey);
    expect(await problemOf(check(future))).toBe('issued_in_future');
    expect(await problemOf(check(notYet))).toBe('not_yet_valid');
  });

  test('without the times it must carry is refused', async () => {
    const token = jwt({ alg: 'RS256', kid: 'r1' }, claims({ exp: undefined }), rsa.privateKey);
    expect(await problemOf(check(token))).toBe('malformed');
  });

  test('with another sign-in’s nonce, or none, is refused', async () => {
    const wrong = jwt({ alg: 'RS256', kid: 'r1' }, claims({ nonce: 'other' }), rsa.privateKey);
    const none = jwt({ alg: 'RS256', kid: 'r1' }, claims({ nonce: undefined }), rsa.privateKey);
    expect(await problemOf(check(wrong))).toBe('nonce');
    expect(await problemOf(check(none))).toBe('nonce');
  });

  test('with a bad signature is refused', async () => {
    const token = jwt({ alg: 'RS256', kid: 'r1' }, claims(), rsa.privateKey);
    const [head, , signature] = token.split('.');
    const changed = `${head}.${b64(claims({ sub: 'someone-else' }))}.${signature}`;
    expect(await problemOf(check(changed))).toBe('signature');
    // Signed by a key the provider does not hold, under one of its kids.
    const forged = jwt({ alg: 'RS256', kid: 'r1' }, claims(), other.privateKey);
    expect(await problemOf(check(forged))).toBe('signature');
  });

  test('with alg none is refused before any key is looked at', async () => {
    let asked = false;
    const token = jwt({ alg: 'none', kid: 'r1' }, claims(), null);
    const problem = await problemOf(
      check(token, {
        keyFor: async () => {
          asked = true;
          return rsa.publicKey;
        },
      }),
    );
    expect(problem).toBe('algorithm');
    expect(asked).toBe(false);
  });

  test('signed with HS256, the public key used as the secret, is refused', async () => {
    const header = b64({ alg: 'HS256', kid: 'r1' });
    const body = b64(claims());
    const pem = rsa.publicKey.export({ type: 'spki', format: 'pem' });
    const mac = createHmac('sha256', pem).update(`${header}.${body}`).digest('base64url');
    expect(await problemOf(check(`${header}.${body}.${mac}`))).toBe('algorithm');
  });

  test('naming a key the provider does not have is refused', async () => {
    const token = jwt({ alg: 'RS256', kid: 'unknown' }, claims(), rsa.privateKey);
    expect(await problemOf(check(token))).toBe('unknown_key');
  });

  test('claiming ES256 over an RSA key is refused', async () => {
    const token = jwt({ alg: 'ES256', kid: 'r1' }, claims(), ec.privateKey);
    expect(await problemOf(check(token))).toBe('signature');
  });

  test('asked for a fresh sign-in, needs auth_time, recent and not in the future', async () => {
    const fresh = { maxAuthAgeSeconds: 120 };
    const signed = (extra: Record<string, unknown>) =>
      jwt({ alg: 'RS256', kid: 'r1' }, claims(extra), rsa.privateKey);
    expect(await problemOf(check(signed({ auth_time: NOW_S - 30 }), fresh))).toBe('accepted');
    // A little clock difference is allowed.
    expect(await problemOf(check(signed({ auth_time: NOW_S - 130 }), fresh))).toBe('accepted');
    expect(await problemOf(check(signed({ auth_time: NOW_S - 300 }), fresh))).toBe('auth_time');
    expect(await problemOf(check(signed({}), fresh))).toBe('auth_time');
    expect(await problemOf(check(signed({ auth_time: String(NOW_S) }), fresh))).toBe('auth_time');
    expect(await problemOf(check(signed({ auth_time: NOW_S + 600 }), fresh))).toBe('auth_time');
  });

  test('not asked for a fresh sign-in, does not look at auth_time', async () => {
    const old = jwt({ alg: 'RS256', kid: 'r1' }, claims({ auth_time: 1 }), rsa.privateKey);
    expect(await problemOf(check(old))).toBe('accepted');
  });

  test('that is not three parts of JSON is refused', async () => {
    expect(await problemOf(check('not-a-token'))).toBe('malformed');
    expect(await problemOf(check('a.b.c'))).toBe('malformed');
  });
});

describe('the address a provider vouches for', () => {
  test('counts only when the provider says it checked it', () => {
    expect(verifiedEmailOf({ email: 'Ada@Example.com', email_verified: true })).toBe(
      'ada@example.com',
    );
    expect(verifiedEmailOf({ email: 'ada@example.com', email_verified: 'true' })).toBe(
      'ada@example.com',
    );
    expect(verifiedEmailOf({ email: 'ada@example.com', email_verified: false })).toBeNull();
    expect(verifiedEmailOf({ email: 'ada@example.com' })).toBeNull();
    expect(verifiedEmailOf({ email: 'not an address', email_verified: true })).toBeNull();
  });

  test('from GitHub is the primary one, and only when GitHub verified it', () => {
    expect(
      githubEmailOf([
        { email: 'side@example.com', primary: false, verified: true },
        { email: 'Main@Example.com', primary: true, verified: true },
      ]),
    ).toBe('main@example.com');
    // A verified address that is not the primary is not taken instead.
    expect(
      githubEmailOf([
        { email: 'side@example.com', primary: false, verified: true },
        { email: 'main@example.com', primary: true, verified: false },
      ]),
    ).toBeNull();
    expect(
      githubEmailOf([{ email: 'side@example.com', primary: false, verified: true }]),
    ).toBeNull();
    expect(githubEmailOf({ message: 'Bad credentials' })).toBeNull();
  });
});

describe('the provider’s keys', () => {
  const jwks = (kid: string, key: KeyObject) => ({
    keys: [{ ...(key.export({ format: 'jwk' }) as webcrypto.JsonWebKey), kid, use: 'sig' }],
  });

  function fakeProvider(sets: unknown[]) {
    const fetched: string[] = [];
    let clock = NOW;
    const cache = new JwksCache(
      async (url) => {
        fetched.push(url);
        return sets[Math.min(fetched.length - 1, sets.length - 1)];
      },
      () => clock,
    );
    return {
      cache,
      fetched,
      tick: (ms: number) => {
        clock += ms;
      },
    };
  }

  test('are fetched once, then kept', async () => {
    const provider = fakeProvider([jwks('r1', rsa.publicKey)]);
    expect(
      await provider.cache.keyFor('https://id.example.com/jwks', 'r1', 'RS256'),
    ).not.toBeNull();
    expect(
      await provider.cache.keyFor('https://id.example.com/jwks', 'r1', 'RS256'),
    ).not.toBeNull();
    expect(provider.fetched).toHaveLength(1);
  });

  test('are fetched again for an unknown kid, but not more than once a minute', async () => {
    const provider = fakeProvider([jwks('r1', rsa.publicKey), jwks('r2', other.publicKey)]);
    const uri = 'https://id.example.com/jwks';
    await provider.cache.keyFor(uri, 'r1', 'RS256');
    // Asked again at once: no new fetch, however many made-up kids arrive.
    expect(await provider.cache.keyFor(uri, 'r2', 'RS256')).toBeNull();
    expect(provider.fetched).toHaveLength(1);
    provider.tick(JWKS_REFETCH_MS);
    // A minute on, the rotated set is read and the new key found.
    expect(await provider.cache.keyFor(uri, 'r2', 'RS256')).not.toBeNull();
    expect(provider.fetched).toHaveLength(2);
  });

  test('are fetched again once their hour is up', async () => {
    const provider = fakeProvider([jwks('r1', rsa.publicKey)]);
    const uri = 'https://id.example.com/jwks';
    await provider.cache.keyFor(uri, 'r1', 'RS256');
    provider.tick(JWKS_TTL_MS);
    await provider.cache.keyFor(uri, 'r1', 'RS256');
    expect(provider.fetched).toHaveLength(2);
  });

  test('a private key published by mistake, or one for encryption, is not used', async () => {
    const leaked = rsa.privateKey.export({ format: 'jwk' }) as webcrypto.JsonWebKey;
    const forEncryption = rsa.publicKey.export({ format: 'jwk' }) as webcrypto.JsonWebKey;
    const provider = fakeProvider([
      {
        keys: [
          { ...leaked, kid: 'r1' },
          { ...forEncryption, kid: 'r2', use: 'enc' },
        ],
      },
    ]);
    expect(await provider.cache.keyFor('https://id.example.com/jwks', 'r1', 'RS256')).toBeNull();
    expect(await provider.cache.keyFor('https://id.example.com/jwks', 'r2', 'RS256')).toBeNull();
  });
});

describe('the discovery document', () => {
  const document = {
    issuer: ISSUER,
    authorization_endpoint: `${ISSUER}/authorize`,
    token_endpoint: `${ISSUER}/token`,
    jwks_uri: `${ISSUER}/jwks`,
    userinfo_endpoint: `${ISSUER}/userinfo`,
  };

  test('is read when it names the issuer it was fetched for, over HTTPS', () => {
    const found = readDiscovery(`${ISSUER}/`, document);
    expect(found.tokenEndpoint).toBe(`${ISSUER}/token`);
    // The specification's default, unless the provider lists only the form.
    expect(found.tokenAuth).toBe('basic');
    expect(
      readDiscovery(ISSUER, {
        ...document,
        token_endpoint_auth_methods_supported: ['client_secret_post'],
      }).tokenAuth,
    ).toBe('post');
  });

  test('is refused when it names another issuer, a plain http endpoint, or no S256', () => {
    expect(() => readDiscovery(ISSUER, { ...document, issuer: 'https://evil.example' })).toThrow(
      DiscoveryRefused,
    );
    expect(() =>
      readDiscovery(ISSUER, { ...document, token_endpoint: 'http://id.example.com/token' }),
    ).toThrow(DiscoveryRefused);
    expect(() =>
      readDiscovery(ISSUER, { ...document, code_challenge_methods_supported: ['plain'] }),
    ).toThrow(DiscoveryRefused);
  });

  test('is refused when an endpoint points at this machine or a private network', () => {
    for (const inward of [
      'https://10.0.0.5/token',
      'https://169.254.169.254/latest',
      'https://metadata.internal/token',
      'https://[::1]/token',
      'https://localhost/token',
    ]) {
      expect(() => readDiscovery(ISSUER, { ...document, token_endpoint: inward })).toThrow(
        DiscoveryRefused,
      );
    }
    // On a developer's own machine, a local test provider is fine.
    expect(
      readDiscovery(ISSUER, { ...document, token_endpoint: 'https://localhost/token' }, true)
        .tokenEndpoint,
    ).toBe('https://localhost/token');
  });
});

describe('inside addresses', () => {
  test('private, loopback and link-local hosts are inside; public ones are not', () => {
    for (const host of [
      'localhost',
      'api.localhost',
      'db.internal',
      'printer.local',
      '127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '[::1]',
      '[fd00::1]',
      '[fe80::1]',
      '[::ffff:127.0.0.1]',
    ]) {
      expect(isInsideHost(host)).toBe(true);
    }
    for (const host of ['accounts.google.com', '172.32.0.1', '8.8.8.8', '[2001:db8::1]']) {
      expect(isInsideHost(host)).toBe(false);
    }
  });
});
