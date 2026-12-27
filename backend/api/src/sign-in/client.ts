import {
  authorizationUrl,
  CONFIRMATION_MAX_AUTH_AGE_SECONDS,
  type Discovery,
  DiscoveryCache,
  githubEmailOf,
  JwksCache,
  type ProviderIdentity,
  suggestedName,
  verifiedEmailOf,
  verifyIdToken,
} from '@robis/auth';
import type { ProviderConfig } from './providers.ts';

/**
 * Talking to the providers, over HTTPS with `fetch` and nothing else:
 * where to send the browser, and, from the code it comes back with, who
 * the person is. Every answer is checked before it is believed: the ID
 * token's signature and claims, GitHub's primary verified address.
 */

const GITHUB_AUTHORIZE = 'https://github.com/login/oauth/authorize';
const GITHUB_TOKEN = 'https://github.com/login/oauth/access_token';
const GITHUB_API = 'https://api.github.com';
/** Long enough for a slow provider, short enough that a stuck one does not hold a sign-in. */
const TIMEOUT_MS = 10_000;
/** Larger than any answer a provider sends here. */
const MAX_ANSWER_BYTES = 1_000_000;

/** Why a provider's answer was not used; logged, and the person told it did not work. */
export class ProviderFailed extends Error {
  constructor(reason: string) {
    super(`sign-in provider: ${reason}`);
    this.name = 'ProviderFailed';
  }
}

/** The provider gave no address it has checked: told apart, as the person can fix it there. */
export class NoVerifiedEmail extends Error {
  constructor() {
    super('sign-in provider: no verified address');
    this.name = 'NoVerifiedEmail';
  }
}

type Ask = { method?: 'GET' | 'POST'; headers?: Record<string, string>; form?: URLSearchParams };

export type CodeAnswer = {
  code: string;
  codeVerifier: string;
  nonce: string | null;
  redirectUri: string;
  /** The person was asked to sign in again (confirming it is you): the token must say they did. */
  signInAgain?: boolean;
};

/** GitHub cannot be made to ask the person to sign in again, so it never confirms. */
const githubCannotAskAgain = () => new ProviderFailed('GitHub cannot ask to sign in again');

/**
 * The body as text, read a piece at a time and given up on as soon as it
 * passes the size limit, so a hostile endpoint cannot make the API hold
 * an endless answer in memory.
 */
async function boundedText(response: Response): Promise<string> {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_ANSWER_BYTES) {
    await response.body?.cancel();
    throw new ProviderFailed('answer too large');
  }
  if (!response.body) return '';
  const reader = response.body.getReader();
  const pieces: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_ANSWER_BYTES) {
      await reader.cancel();
      throw new ProviderFailed('answer too large');
    }
    pieces.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(pieces));
}

export class ProviderClient {
  private readonly discovery: DiscoveryCache;
  private readonly keys: JwksCache;

  constructor(
    private readonly fetcher: typeof fetch = fetch,
    allowLocalHttp = false,
  ) {
    const getJson = (url: string) => this.json(url);
    this.discovery = new DiscoveryCache(getJson, allowLocalHttp);
    this.keys = new JwksCache(getJson);
  }

  /** One request, as JSON: never following a redirect, with a time limit and a size limit. */
  private async json(url: string, ask: Ask = {}): Promise<unknown> {
    const response = await this.fetcher(url, {
      method: ask.method ?? 'GET',
      headers: { accept: 'application/json', ...ask.headers },
      body: ask.form,
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await boundedText(response);
    if (!response.ok) throw new ProviderFailed(`${new URL(url).host} answered ${response.status}`);
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new ProviderFailed(`${new URL(url).host} answered something other than JSON`);
    }
  }

  /** The provider's page to send the browser to. */
  async authorizationUrl(
    provider: ProviderConfig,
    ask: {
      redirectUri: string;
      state: string;
      nonce: string | null;
      codeChallenge: string;
      /** Make the person sign in again, even when the provider remembers them. */
      signInAgain?: boolean;
    },
  ): Promise<string> {
    if (ask.signInAgain && provider.kind === 'github') throw githubCannotAskAgain();
    const endpoint =
      provider.kind === 'github'
        ? GITHUB_AUTHORIZE
        : (await this.discovery.discover(provider.issuer)).authorizationEndpoint;
    return authorizationUrl(endpoint, {
      clientId: provider.clientId,
      redirectUri: ask.redirectUri,
      scope: provider.scope,
      state: ask.state,
      ...(ask.nonce ? { nonce: ask.nonce } : {}),
      codeChallenge: ask.codeChallenge,
      signInAgain: ask.signInAgain === true,
    });
  }

  /** Who the person is, from the code the provider sent back. */
  identify(provider: ProviderConfig, answer: CodeAnswer): Promise<ProviderIdentity> {
    return provider.kind === 'github'
      ? this.identifyOnGithub(provider, answer)
      : this.identifyWithOidc(provider, answer);
  }

  private async exchange(
    provider: ProviderConfig,
    tokenEndpoint: string,
    answer: CodeAnswer,
    auth: 'basic' | 'post',
  ): Promise<Record<string, unknown>> {
    const form = new URLSearchParams({
      grant_type: 'authorization_code',
      code: answer.code,
      redirect_uri: answer.redirectUri,
      code_verifier: answer.codeVerifier,
    });
    const headers: Record<string, string> = {
      'content-type': 'application/x-www-form-urlencoded',
    };
    if (auth === 'basic') {
      // RFC 6749, 2.3.1: each half form-encoded before they are joined.
      const user = encodeURIComponent(provider.clientId);
      const secret = encodeURIComponent(provider.clientSecret);
      headers.authorization = `Basic ${Buffer.from(`${user}:${secret}`).toString('base64')}`;
    } else {
      form.set('client_id', provider.clientId);
      form.set('client_secret', provider.clientSecret);
    }
    const tokens = (await this.json(tokenEndpoint, { method: 'POST', headers, form })) as Record<
      string,
      unknown
    > | null;
    if (!tokens || typeof tokens !== 'object') throw new ProviderFailed('no tokens');
    return tokens;
  }

  private async identifyWithOidc(
    provider: ProviderConfig,
    answer: CodeAnswer,
  ): Promise<ProviderIdentity> {
    if (!answer.nonce) throw new ProviderFailed('no nonce kept');
    const found = await this.discovery.discover(provider.issuer);
    const tokens = await this.exchange(provider, found.tokenEndpoint, answer, found.tokenAuth);
    if (typeof tokens.id_token !== 'string') throw new ProviderFailed('no ID token');

    const claims = await verifyIdToken(tokens.id_token, {
      keyFor: (kid, alg) => this.keys.keyFor(found.jwksUri, kid, alg),
      issuers: [found.issuer, ...provider.alsoIssuers],
      audience: provider.clientId,
      nonce: answer.nonce,
      ...(answer.signInAgain ? { maxAuthAgeSeconds: CONFIRMATION_MAX_AUTH_AGE_SECONDS } : {}),
    });
    const email =
      verifiedEmailOf(claims) ??
      (claims.email === undefined ? await this.userinfoEmail(found, tokens, claims.sub) : null);
    if (!email) throw new NoVerifiedEmail();
    return {
      provider: provider.id,
      issuer: provider.issuer,
      subject: claims.sub,
      email,
      name: suggestedName(claims.name),
    };
  }

  /**
   * The address from the userinfo endpoint, for a provider that leaves it
   * out of the ID token: only when it answers for the same person.
   */
  private async userinfoEmail(
    found: Discovery,
    tokens: Record<string, unknown>,
    subject: string,
  ): Promise<string | null> {
    if (!found.userinfoEndpoint || typeof tokens.access_token !== 'string') return null;
    const info = (await this.json(found.userinfoEndpoint, {
      headers: { authorization: `Bearer ${tokens.access_token}` },
    })) as Record<string, unknown> | null;
    if (!info || info.sub !== subject) return null;
    return verifiedEmailOf(info);
  }

  private githubGet(path: string, token: string) {
    return this.json(`${GITHUB_API}${path}`, {
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token}`,
        // GitHub refuses a request without one.
        'user-agent': 'Robis',
        'x-github-api-version': '2022-11-28',
      },
    });
  }

  private async identifyOnGithub(
    provider: ProviderConfig,
    answer: CodeAnswer,
  ): Promise<ProviderIdentity> {
    if (answer.signInAgain) throw githubCannotAskAgain();
    // GitHub takes the secret in the form, and answers a bad code with 200
    // and an `error` field rather than an access token.
    const tokens = await this.exchange(provider, GITHUB_TOKEN, answer, 'post');
    if (typeof tokens.access_token !== 'string') throw new ProviderFailed('no access token');
    const token = tokens.access_token;
    const user = (await this.githubGet('/user', token)) as Record<string, unknown> | null;
    if (!user || typeof user.id !== 'number' || !Number.isSafeInteger(user.id)) {
      throw new ProviderFailed('no user id');
    }
    const email = githubEmailOf(await this.githubGet('/user/emails', token));
    if (!email) throw new NoVerifiedEmail();
    return {
      provider: provider.id,
      issuer: provider.issuer,
      // The numeric id: a login can be renamed and taken by someone else.
      subject: String(user.id),
      email,
      name: suggestedName(user.name) ?? suggestedName(user.login),
    };
  }
}
