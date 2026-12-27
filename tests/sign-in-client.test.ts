import { describe, expect, test } from 'bun:test';
import { generateKeyPairSync, sign, type webcrypto } from 'node:crypto';
import { NoVerifiedEmail, ProviderClient, ProviderFailed } from '@robis/api/sign-in-client';
import { GOOGLE_ISSUER, redirectUriFor, signInProvidersFrom } from '@robis/api/sign-in-providers';
import { IdTokenRefused } from '@robis/auth';

/**
 * The providers, configured from the environment, and spoken to through a
 * stand-in `fetch`: never the network.
 */

const NONE = {
  NODE_ENV: 'production',
  SIGN_IN_GOOGLE_CLIENT_ID: '',
  SIGN_IN_GOOGLE_CLIENT_SECRET: '',
  SIGN_IN_GITHUB_CLIENT_ID: '',
  SIGN_IN_GITHUB_CLIENT_SECRET: '',
  SIGN_IN_OIDC_ISSUER: '',
  SIGN_IN_OIDC_CLIENT_ID: '',
  SIGN_IN_OIDC_CLIENT_SECRET: '',
  SIGN_IN_OIDC_NAME: '',
};

describe('configuring the providers', () => {
  test('none are on unless configured', () => {
    expect(signInProvidersFrom(NONE)).toEqual([]);
  });

  test('each is on with its id and secret, in the order of the buttons', () => {
    const providers = signInProvidersFrom({
      ...NONE,
      SIGN_IN_GOOGLE_CLIENT_ID: 'g-id',
      SIGN_IN_GOOGLE_CLIENT_SECRET: 'g-secret',
      SIGN_IN_GITHUB_CLIENT_ID: 'h-id',
      SIGN_IN_GITHUB_CLIENT_SECRET: 'h-secret',
      SIGN_IN_OIDC_ISSUER: 'https://sso.acme.example/',
      SIGN_IN_OIDC_CLIENT_ID: 'o-id',
      SIGN_IN_OIDC_CLIENT_SECRET: 'o-secret',
      SIGN_IN_OIDC_NAME: 'Acme',
    });
    expect(providers.map((p) => [p.id, p.label])).toEqual([
      ['google', 'Google'],
      ['github', 'GitHub'],
      ['oidc', 'Acme'],
    ]);
    expect(providers[2]!.issuer).toBe('https://sso.acme.example');
  });

  test('half a pair, or a company sign-in without HTTPS or a name, stops the server', () => {
    expect(() => signInProvidersFrom({ ...NONE, SIGN_IN_GOOGLE_CLIENT_ID: 'g-id' })).toThrow(
      /must be set together/,
    );
    const company = {
      ...NONE,
      SIGN_IN_OIDC_ISSUER: 'http://sso.acme.example',
      SIGN_IN_OIDC_CLIENT_ID: 'o-id',
      SIGN_IN_OIDC_CLIENT_SECRET: 'o-secret',
      SIGN_IN_OIDC_NAME: 'Acme',
    };
    expect(() => signInProvidersFrom(company)).toThrow(/https/);
    expect(() => signInProvidersFrom({ ...company, SIGN_IN_OIDC_NAME: '' })).toThrow(
      /must be set together/,
    );
  });

  test('the return address is the API behind the web origin', () => {
    expect(redirectUriFor('https://robis.example', 'google')).toBe(
      'https://robis.example/api/auth/providers/google/callback',
    );
  });
});

type Call = { url: string; method: string; body: string; headers: Record<string, string> };

/** A stand-in `fetch` answering from a table of URLs, recording each call. */
function fakeFetch(routes: Record<string, (call: Call) => unknown>) {
  const calls: Call[] = [];
  const fetcher = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    const call: Call = {
      url,
      method: init?.method ?? 'GET',
      body: init?.body ? String(init.body) : '',
      headers: (init?.headers ?? {}) as Record<string, string>,
    };
    calls.push(call);
    const answer = routes[url];
    if (!answer) return new Response('not found', { status: 404 });
    return Response.json(answer(call));
  }) as typeof fetch;
  return { fetcher, calls };
}

const google = signInProvidersFrom({
  ...NONE,
  SIGN_IN_GOOGLE_CLIENT_ID: 'g-id',
  SIGN_IN_GOOGLE_CLIENT_SECRET: 'g-secret',
})[0]!;

const github = signInProvidersFrom({
  ...NONE,
  SIGN_IN_GITHUB_CLIENT_ID: 'h-id',
  SIGN_IN_GITHUB_CLIENT_SECRET: 'h-secret',
})[0]!;

describe('signing in with Google', () => {
  const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const idToken = (claims: Record<string, unknown>) => {
    const signed = `${b64({ alg: 'RS256', kid: 'k1' })}.${b64(claims)}`;
    return `${signed}.${sign('sha256', Buffer.from(signed), keys.privateKey).toString('base64url')}`;
  };
  const now = Math.floor(Date.now() / 1000);

  function googleAnswering(claims: Record<string, unknown>) {
    return fakeFetch({
      'https://accounts.google.com/.well-known/openid-configuration': () => ({
        issuer: GOOGLE_ISSUER,
        authorization_endpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
        token_endpoint: 'https://oauth2.googleapis.com/token',
        jwks_uri: 'https://www.googleapis.com/oauth2/v3/certs',
        token_endpoint_auth_methods_supported: ['client_secret_post', 'client_secret_basic'],
        code_challenge_methods_supported: ['plain', 'S256'],
      }),
      'https://www.googleapis.com/oauth2/v3/certs': () => ({
        keys: [
          {
            ...(keys.publicKey.export({ format: 'jwk' }) as webcrypto.JsonWebKey),
            kid: 'k1',
            alg: 'RS256',
            use: 'sig',
          },
        ],
      }),
      'https://oauth2.googleapis.com/token': () => ({
        access_token: 'at',
        id_token: idToken({
          iss: 'accounts.google.com',
          aud: 'g-id',
          sub: '1234567890',
          iat: now,
          exp: now + 3600,
          nonce: 'n',
          name: 'Ada Lovelace',
          ...claims,
        }),
      }),
    });
  }

  const answer = {
    code: 'the-code',
    codeVerifier: 'the-verifier',
    nonce: 'n',
    redirectUri: redirectUriFor('https://robis.example', 'google'),
  };

  test('sends the browser to Google’s page, found by discovery', async () => {
    const { fetcher } = googleAnswering({});
    const url = new URL(
      await new ProviderClient(fetcher).authorizationUrl(google, {
        redirectUri: answer.redirectUri,
        state: 's',
        nonce: 'n',
        codeChallenge: 'c',
      }),
    );
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(url.searchParams.get('scope')).toBe('openid email profile');
  });

  test('swaps the code, with the verifier, for a checked identity', async () => {
    const { fetcher, calls } = googleAnswering({ email: 'ada@example.com', email_verified: true });
    const identity = await new ProviderClient(fetcher).identify(google, answer);
    expect(identity).toEqual({
      provider: 'google',
      issuer: GOOGLE_ISSUER,
      subject: '1234567890',
      email: 'ada@example.com',
      name: 'Ada Lovelace',
    });
    const exchange = calls.find((call) => call.url === 'https://oauth2.googleapis.com/token')!;
    const form = new URLSearchParams(exchange.body);
    expect(form.get('code_verifier')).toBe('the-verifier');
    expect(form.get('redirect_uri')).toBe(answer.redirectUri);
    // The secret in a Basic header, not in the form.
    expect(form.has('client_secret')).toBe(false);
    expect(exchange.headers.authorization).toStartWith('Basic ');
  });

  test('refuses an address Google has not checked', async () => {
    const { fetcher } = googleAnswering({ email: 'ada@example.com', email_verified: false });
    await expect(new ProviderClient(fetcher).identify(google, answer)).rejects.toBeInstanceOf(
      NoVerifiedEmail,
    );
  });

  test('confirming it is you: asks Google to make the person sign in again', async () => {
    const { fetcher } = googleAnswering({});
    const url = new URL(
      await new ProviderClient(fetcher).authorizationUrl(google, {
        redirectUri: answer.redirectUri,
        state: 's',
        nonce: 'n',
        codeChallenge: 'c',
        signInAgain: true,
      }),
    );
    expect(url.searchParams.get('prompt')).toBe('login');
    expect(url.searchParams.get('max_age')).toBe('0');
  });

  test('confirming it is you: takes only a token saying the sign-in was just now', async () => {
    const verified = { email: 'ada@example.com', email_verified: true };
    const again = { ...answer, signInAgain: true };
    const fresh = googleAnswering({ ...verified, auth_time: now - 20 });
    expect((await new ProviderClient(fresh.fetcher).identify(google, again)).subject).toBe(
      '1234567890',
    );
    for (const stale of [{}, { auth_time: now - 3600 }]) {
      const { fetcher } = googleAnswering({ ...verified, ...stale });
      const refused = await new ProviderClient(fetcher).identify(google, again).catch((e) => e);
      expect(refused).toBeInstanceOf(IdTokenRefused);
      expect((refused as IdTokenRefused).problem).toBe('auth_time');
    }
  });

  test('refuses a token made for another sign-in', async () => {
    const { fetcher } = googleAnswering({
      email: 'ada@example.com',
      email_verified: true,
      nonce: 'x',
    });
    await expect(new ProviderClient(fetcher).identify(google, answer)).rejects.toThrow(/nonce/);
  });
});

describe('signing in with GitHub', () => {
  function githubAnswering(emails: unknown) {
    return fakeFetch({
      'https://github.com/login/oauth/access_token': () => ({ access_token: 'gh-token' }),
      'https://api.github.com/user': () => ({ id: 583231, login: 'octocat', name: null }),
      'https://api.github.com/user/emails': () => emails,
    });
  }
  const answer = {
    code: 'c',
    codeVerifier: 'v',
    nonce: null,
    redirectUri: redirectUriFor('https://robis.example', 'github'),
  };

  test('uses the numeric id and the primary verified address', async () => {
    const { fetcher, calls } = githubAnswering([
      { email: 'side@example.com', primary: false, verified: true },
      { email: 'octo@example.com', primary: true, verified: true },
    ]);
    const identity = await new ProviderClient(fetcher).identify(github, answer);
    expect(identity).toMatchObject({
      provider: 'github',
      subject: '583231',
      email: 'octo@example.com',
      name: 'octocat',
    });
    const exchange = new URLSearchParams(calls[0]!.body);
    expect(exchange.get('code_verifier')).toBe('v');
  });

  test('never confirms it is you: GitHub cannot be made to ask again', async () => {
    const { fetcher, calls } = githubAnswering([
      { email: 'octo@example.com', primary: true, verified: true },
    ]);
    const client = new ProviderClient(fetcher);
    await expect(
      client.authorizationUrl(github, {
        redirectUri: answer.redirectUri,
        state: 's',
        nonce: null,
        codeChallenge: 'c',
        signInAgain: true,
      }),
    ).rejects.toBeInstanceOf(ProviderFailed);
    await expect(client.identify(github, { ...answer, signInAgain: true })).rejects.toBeInstanceOf(
      ProviderFailed,
    );
    // Refused before the code was spent at GitHub.
    expect(calls).toHaveLength(0);
  });

  test('refuses when the primary address is not verified', async () => {
    const { fetcher } = githubAnswering([
      { email: 'side@example.com', primary: false, verified: true },
      { email: 'octo@example.com', primary: true, verified: false },
    ]);
    await expect(new ProviderClient(fetcher).identify(github, answer)).rejects.toBeInstanceOf(
      NoVerifiedEmail,
    );
  });
});

describe('answers from a provider', () => {
  const ask = {
    redirectUri: 'https://robis.example/cb',
    state: 's',
    nonce: 'n',
    codeChallenge: 'c',
  };

  test('one larger than the limit is given up on, said or not', async () => {
    const big = 'x'.repeat(1_000_001);
    const declared = (async () =>
      new Response(big, {
        headers: { 'content-length': String(big.length) },
      })) as unknown as typeof fetch;
    const streamed = (async () =>
      new Response(
        new ReadableStream({
          start(controller) {
            for (let piece = 0; piece < 3; piece += 1) {
              controller.enqueue(new TextEncoder().encode('x'.repeat(400_000)));
            }
            controller.close();
          },
        }),
      )) as unknown as typeof fetch;
    for (const fetcher of [declared, streamed]) {
      await expect(new ProviderClient(fetcher).authorizationUrl(google, ask)).rejects.toThrow(
        new ProviderFailed('answer too large'),
      );
    }
  });
});
